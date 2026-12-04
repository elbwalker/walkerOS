import type {
  Collector,
  Destination,
  Elb,
  Flow,
  Logger,
  Mapping,
  StandardEventName,
  Source,
  Store,
  Transformer,
  Trigger,
  WalkerOS,
} from '@walkeros/core';
import {
  createIngest,
  getErrorMessage,
  getEvent,
  isObject,
  isStoreValue,
  StepError,
  toFailureReason,
} from '@walkeros/core';
import { applyExample, toSerializable } from '@walkeros/core/dev';
import { startFlow } from '../flow';
import { wrapEnv } from '../wrapEnv';
import type { Boundary, EnvAnswer, EnvBoundary } from './boundary';
import { answerEnv, installBoundary } from './boundary';

/**
 * The typed step-example runner: every example runs through a real collector
 * (`startFlow`), mocked only at the boundary (the package's examples env, or
 * the kit's fetch boundary), and its `out` and `outcome` are compared with
 * what the step did. One implementation with a thin binding per step kind.
 * A web step runs on its page (`Flow.StepPage`, from `@walkeros/web-core/dev`).
 */

/** The id every run registers its step under. */
export const STEP_ID = 'step';

/** The run phase a boundary records: requests made by `init` are `init`. */
type Phase = 'init' | 'push';

export interface LogLine {
  level: Logger.Level;
  message: string;
  context: Logger.LogContext;
  scope: string[];
}

/** The package's examples env (`examples.env`): the mocks and their paths. */
export interface ExamplesEnv {
  push: Record<string, unknown>;
  simulation: string[];
}

/** `examples.env` read as mocks plus paths; a bare mock object has no paths. */
export function readEnv(
  env: Record<string, unknown> | undefined,
): ExamplesEnv | undefined {
  if (!env) return undefined;
  const push = isObject(env.push) ? env.push : env;
  const simulation = Array.isArray(env.simulation)
    ? env.simulation.filter((path): path is string => typeof path === 'string')
    : [];
  return { push, simulation };
}

/** What one input is: an event to push or a walker command. */
export interface Input {
  event?: WalkerOS.DeepPartialEvent;
  command?: Flow.StepCommand;
  data?: unknown;
  ingest?: Record<string, unknown>;
}

export function isEvent(value: unknown): value is WalkerOS.DeepPartialEvent {
  return isObject(value) && typeof value.name === 'string';
}

function isRule(value: unknown): value is Mapping.Rule {
  return isObject(value);
}

/** The input an example describes, or a problem with it. */
export function inputOf(example: Flow.StepExample): Input | string {
  if (example.command) return { command: example.command, data: example.in };
  if (isEvent(example.in)) return { event: example.in };
  return 'its in is neither an event (an object with a name) nor a command';
}

/** Entity and action of an event name. */
function keysOf(event: WalkerOS.DeepPartialEvent): [string, string] {
  const [entity = '', action = ''] = (event.name ?? '').split(' ');
  return [event.entity ?? entity, event.action ?? action];
}

/**
 * R2: an example's own rule, as the destination's mapping for its event;
 * without one the destination's configured mapping applies.
 */
export function mappingOf(
  example: Flow.StepExample,
  input: Input,
): Mapping.Rules | undefined {
  if (!input.event || !isRule(example.mapping)) return undefined;
  const [entity, action] = keysOf(input.event);
  return { [entity]: { [action]: example.mapping } };
}

/** How the boundary answers an example's `respond`. */
export function answerOf(respond?: Flow.StepRespond): Flow.StepAnswer {
  if (!respond) return {};
  return { status: respond.status, body: respond.body, error: respond.error };
}

/** The SDK boundary's answer to an example's `respond`. */
export function envAnswerOf(respond?: Flow.StepRespond): EnvAnswer {
  if (!respond) return { kind: 'pass' };
  if (respond.error === 'timeout') return { kind: 'hang' };
  if (respond.error === 'network')
    return { kind: 'reject', error: new Error('Network error') };
  if (respond.status !== undefined && respond.status >= 400)
    return {
      kind: 'reject',
      error: new StepError(`HTTP ${respond.status}`, {
        code: 'transport',
        status: respond.status,
        body: respond.body,
      }),
    };
  // A 2xx body answers in the call's place, so the step reads it.
  if (respond.body !== undefined)
    return { kind: 'resolve', value: respond.body };
  return { kind: 'pass' };
}

/** Timeout of runs that wait for a collector timeout (ms). */
export const RUN_TIMEOUT = 1000;

/** Whether the test runs on fake timers (jest's modern or legacy fakes). */
export function timersAreFake(): boolean {
  return '_isMockFunction' in setTimeout || 'clock' in setTimeout;
}

/** Setup of one run: what the step gets and what the boundaries answer. */
export interface Setup {
  settings?: unknown;
  /** Extra step config (mapping, batch, timeout, consent, loadScript). */
  config?: Record<string, unknown>;
  /** Examples env; without it the step runs on its own env, at the boundary. */
  env?: ExamplesEnv;
  /** The page a web step runs on: its transports, its scripts. */
  page?: Flow.StepPage;
  /** Merge the page's globals over the env's `push` (its scripts land there). */
  pageGlobals?: boolean;
  answers?: (index: number) => Flow.StepAnswer;
  envAnswers?: (index: number) => EnvAnswer;
  /** Records every settings key the step reads (kit item 6). */
  reads?: Set<string>;
  /** Receives what init threw (kit item 4). */
  initError?: (error: unknown) => void;
}

/** One input's run: its result and what happened at the boundaries. */
export interface Step {
  result: Elb.PushResult;
  effects: Flow.StepEffect[];
  logs: LogLine[];
  /** Requests or SDK calls still unanswered when the push settled. */
  pending: number;
}

/** A started flow with one step and the boundaries around it. */
export interface Session {
  collector: Collector.Instance;
  logs: LogLine[];
  boundary: Boundary;
  envBoundary?: EnvBoundary;
  /** Requests and SDK calls made while the step initialized. */
  initCalls(): number;
  /** What the step did while it initialized: an init example's out. */
  initEffects(): Flow.StepEffect[];
  /** Scripts added to the page (web), with and without the marker. */
  scripts(): { marked: number; unmarked: number };
  run(input: Input): Promise<Step>;
  close(): Promise<void>;
}

/** Keys a read of settings may touch without being a setting. */
const IGNORED_READS = new Set([
  ...Object.getOwnPropertyNames(Object.prototype),
  'toJSON',
  'then',
  '$$typeof',
  'asymmetricMatch',
  'nodeType',
  'tagName',
]);

/** Settings as a Proxy that records every key read, else as given. */
function settingsOf(setup: Setup): unknown {
  const { settings, reads } = setup;
  if (!reads || !isObject(settings)) return settings;
  const record = (key: string | symbol) => {
    if (typeof key === 'string' && !IGNORED_READS.has(key)) reads.add(key);
  };
  return new Proxy(settings, {
    get(target, key, receiver) {
      record(key);
      return Reflect.get(target, key, receiver);
    },
    has(target, key) {
      record(key);
      return Reflect.has(target, key);
    },
  });
}

/** Runs `fn` as the init phase; its errors go to `initError`. */
async function inInit<R>(
  setPhase: (phase: Phase) => void,
  setup: Setup,
  fn: () => R | Promise<R>,
): Promise<R> {
  setPhase('init');
  try {
    return await fn();
  } catch (error) {
    setup.initError?.(error);
    throw error;
  } finally {
    setPhase('push');
  }
}

/** Open a session: install the boundaries, start the flow `bind` describes. */
async function open(
  setup: Setup,
  bind: (
    setPhase: (phase: Phase) => void,
    env: Record<string, unknown> | undefined,
  ) => Collector.InitConfig,
  effectsOf?: () => Flow.StepEffect[],
): Promise<Session> {
  const logs: LogLine[] = [];
  const boundary = installBoundary(setup.answers, setup.page);

  let envBoundary: EnvBoundary | undefined;
  let env: Record<string, unknown> | undefined;
  let recorded: Array<{ fn: string; args: unknown[] }> = [];
  if (setup.env) {
    const globals = setup.pageGlobals ? boundary.page?.globals : undefined;
    envBoundary = answerEnv(
      globals ? { ...setup.env.push, ...globals } : setup.env.push,
      setup.env.simulation,
      setup.envAnswers,
    );
    if (setup.env.simulation.length) {
      const wrapped = wrapEnv({
        ...envBoundary.env,
        simulation: setup.env.simulation,
      });
      env = wrapped.wrappedEnv;
      recorded = wrapped.calls;
    } else env = envBoundary.env;
  }

  // Calls recorded while the step initializes belong to the init phase:
  // item 5 reads them there, and no example's effects ever include them.
  const initRecorded = new Set<number>();
  let initFrom: number | undefined;
  const setPhase = (phase: Phase) => {
    boundary.phase = phase;
    if (envBoundary) envBoundary.phase = phase;
    if (phase === 'init') initFrom = recorded.length;
    else if (initFrom !== undefined) {
      for (let index = initFrom; index < recorded.length; index++)
        initRecorded.add(index);
      initFrom = undefined;
    }
  };

  const handler: Logger.Handler = (level, message, context, scope) => {
    logs.push({ level, message, context, scope });
  };
  const config = bind(setPhase, env);

  let collector: Collector.Instance;
  try {
    ({ collector } = await startFlow({
      ...config,
      logger: { level: 'DEBUG', handler },
    }));
  } catch (error) {
    boundary.restore();
    throw error;
  }

  /** What the step did for its inputs, or (`init`) while it initialized. */
  const effectsIn = (init: boolean): Flow.StepEffect[] => {
    if (effectsOf) return init ? [] : effectsOf();
    if (setup.env)
      return recorded.flatMap(({ fn, args }, index) => {
        if (initRecorded.has(index) !== init) return [];
        const effect: Flow.StepEffect = [fn, ...args];
        return [effect];
      });
    return boundary.requests
      .filter((request) => (request.phase === 'init') === init)
      .map((request) => request.effect);
  };
  const effects = () => effectsIn(false);

  return {
    collector,
    logs,
    boundary,
    envBoundary,
    initCalls: () =>
      boundary.requests.filter((request) => request.phase === 'init').length +
      (envBoundary?.calls.filter((call) => call.phase === 'init').length ?? 0),
    initEffects: () => effectsIn(true),
    scripts: () => boundary.page?.scripts() ?? { marked: 0, unmarked: 0 },
    run: async (input) => {
      const effectsBefore = effects().length;
      const logsBefore = logs.length;
      const result = input.command
        ? await collector.command(input.command, input.data)
        : await collector.push(
            input.event ?? {},
            input.ingest
              ? { ingest: { ...createIngest('kit'), ...input.ingest } }
              : undefined,
          );
      return {
        result,
        effects: effects().slice(effectsBefore),
        logs: logs.slice(logsBefore),
        pending: boundary.pending() + (envBoundary?.pending() ?? 0),
      };
    },
    close: async () => {
      try {
        await collector.command('shutdown');
      } finally {
        // The page goes with the boundary: the scripts this run added are
        // removed, so the next run starts on the page it found.
        boundary.restore();
      }
    },
  };
}

/** A destination with its init run in the init phase. */
function instrumentDestination(
  step: Destination.Instance<Destination.TypesGeneric>,
  setPhase: (phase: Phase) => void,
  setup: Setup,
): Destination.Instance<Destination.TypesGeneric> {
  const init = step.init;
  if (!init) return step;
  return {
    ...step,
    init: (context) => inInit(setPhase, setup, () => init.call(step, context)),
  };
}

export function openDestination(
  step: Destination.Instance<Destination.TypesGeneric>,
  setup: Setup,
): Promise<Session> {
  return open(setup, (setPhase, env) => ({
    destinations: {
      [STEP_ID]: {
        code: instrumentDestination(step, setPhase, setup),
        config: {
          // The push path: a destination's default `config.batch` is off
          // unless the run sets its own batch (item 9 tests pushBatch).
          batch: undefined,
          ...setup.config,
          ...(setup.settings !== undefined
            ? { settings: settingsOf(setup) }
            : {}),
          ...(env ? { env } : {}),
        },
      },
    },
  }));
}

/** What a destination's `before` chain delivered: the transformer's effects. */
export function openTransformer(
  step: Transformer.Init<Transformer.TypesGeneric>,
  setup: Setup,
): Promise<Session> {
  const delivered: Flow.StepEffect[] = [];
  const capture: Destination.Instance = {
    type: 'capture',
    config: {},
    push: (event) => {
      delivered.push(['return', { event }]);
    },
  };
  return open(
    setup,
    (setPhase, env) => {
      const code: Transformer.Init<Transformer.TypesGeneric> = (context) =>
        inInit(setPhase, setup, async () => {
          const instance = await step(context);
          const init = instance.init;
          if (!init) return instance;
          return {
            ...instance,
            init: (initContext) =>
              inInit(setPhase, setup, () => init.call(instance, initContext)),
          };
        });
      return {
        transformers: {
          [STEP_ID]: {
            code,
            config: {
              ...setup.config,
              ...(setup.settings !== undefined
                ? { settings: settingsOf(setup) }
                : {}),
            },
            // Where a flow's transformer entry carries it: the factory gets
            // it as context.env, init and push through the config it returns.
            ...(env ? { env } : {}),
          },
        },
        // Under the step's id too, so its failure reads like a destination's.
        destinations: { [STEP_ID]: { code: capture, before: STEP_ID } },
      };
    },
    () => delivered,
  );
}

/** A store's operations on the collector's own instance. */
export function openStore(
  step: Store.Init<Store.TypesGeneric>,
  setup: Setup,
): Promise<Session> {
  return open(setup, (setPhase, env) => ({
    stores: {
      [STEP_ID]: {
        code: (context) => inInit(setPhase, setup, () => step(context)),
        config: {
          ...setup.config,
          ...(setup.settings !== undefined
            ? { settings: settingsOf(setup) }
            : {}),
        },
        // Where a flow's store entry carries it: the store's context.env.
        ...(env ? { env } : {}),
      },
    },
  }));
}

/** A source started in the init phase; its events stop at the collector. */
export function openSource(
  step: Source.Init<Source.TypesGeneric>,
  setup: Setup,
): Promise<Session> {
  return open(setup, (setPhase, env) => ({
    sources: {
      [STEP_ID]: {
        code: (context) => inInit(setPhase, setup, () => step(context)),
        config: {
          ...setup.config,
          ...(setup.settings !== undefined
            ? { settings: settingsOf(setup) }
            : {}),
        },
        ...(env ? { env } : {}),
      },
    },
  }));
}

/** A store operation an example describes. */
export interface StoreOperation {
  operation: 'get' | 'set' | 'delete';
  key: string;
  value?: unknown;
}

export function isStoreOperation(value: unknown): value is StoreOperation {
  return (
    isObject(value) &&
    typeof value.key === 'string' &&
    (value.operation === 'get' ||
      value.operation === 'set' ||
      value.operation === 'delete')
  );
}

/** Run one store operation; its effect is the operation and its result. */
export async function runStoreOperation(
  session: Session,
  operation: StoreOperation,
): Promise<Flow.StepEffect> {
  const store = session.collector.stores[STEP_ID];
  if (!store) throw new Error('The store did not start');
  if (operation.operation === 'get')
    return ['get', operation.key, await store.get(operation.key)];
  if (operation.operation === 'set') {
    if (!isStoreValue(operation.value))
      throw new Error(`The value to set ${operation.key} is not a store value`);
    await store.set(operation.key, operation.value);
    return ['set', operation.key, operation.value];
  }
  await store.delete(operation.key);
  return ['delete', operation.key];
}

/** Structural equality; a key whose value is undefined counts as absent. */
export function isEqual(a: unknown, b: unknown): boolean {
  if (Object.is(a, b)) return true;
  if (Array.isArray(a) || Array.isArray(b)) {
    if (!Array.isArray(a) || !Array.isArray(b) || a.length !== b.length)
      return false;
    return a.every((value, index) => isEqual(value, b[index]));
  }
  if (isObject(a) && isObject(b)) {
    const keysOfA = Object.keys(a).filter((key) => a[key] !== undefined);
    const keysOfB = Object.keys(b).filter((key) => b[key] !== undefined);
    if (keysOfA.length !== keysOfB.length) return false;
    return keysOfA.every((key) => isEqual(a[key], b[key]));
  }
  return false;
}

/** A value as short readable text for a problem message. */
export function show(value: unknown): string {
  let text: string;
  try {
    text =
      JSON.stringify(value, (_, inner: unknown) =>
        inner === undefined ? 'undefined' : inner,
      ) ?? String(value);
  } catch {
    text = String(value);
  }
  return text.length > 400 ? `${text.slice(0, 400)}...` : text;
}

/** The outcome a result reports for the step. */
export function outcomeOf(
  result: Elb.PushResult,
): Flow.StepOutcome | undefined {
  const failed = result.failed?.[STEP_ID]?.reason;
  if (failed)
    return 'retryable' in failed
      ? { status: 'failed', code: failed.code, retryable: failed.retryable }
      : { status: 'failed', code: failed.code };
  const queued = result.queued?.[STEP_ID]?.reason;
  if (queued) return { status: 'queued', code: queued.code };
  if (!result.ok && result.reason)
    return {
      status: 'failed',
      code: result.reason.code,
      retryable: result.reason.retryable,
    };
  return undefined;
}

/** Problems of an outcome against the example's declared one. */
export function compareOutcome(
  actual: Flow.StepOutcome | undefined,
  expected: Flow.StepOutcome | undefined,
): string | undefined {
  if (!expected) {
    if (actual?.status === 'failed')
      return `failed with ${actual.code} but declares no outcome`;
    return undefined;
  }
  if (!actual) return `expected ${expected.status} ${expected.code}, got none`;
  if (actual.status !== expected.status || actual.code !== expected.code)
    return `expected ${expected.status} ${expected.code}, got ${actual.status} ${actual.code}`;
  if (
    expected.retryable !== undefined &&
    actual.retryable !== expected.retryable
  )
    return `expected retryable ${expected.retryable}, got ${actual.retryable}`;
  return undefined;
}

/**
 * A value in the JSON form `walkerOS.json` publishes an out in: a value with
 * its own `toJSON` is what that returns (a `Date` its ISO string, a `Buffer`
 * its bytes), an object drops its function values, an array drops its
 * trailing functions and holds `null` for a function inside it.
 */
export function publishedForm(value: unknown): unknown {
  if (
    typeof value === 'object' &&
    value !== null &&
    'toJSON' in value &&
    typeof value.toJSON === 'function'
  ) {
    const json: unknown = value.toJSON();
    return publishedForm(json);
  }
  if (Array.isArray(value)) {
    let end = value.length;
    while (end && typeof value[end - 1] === 'function') end--;
    return value
      .slice(0, end)
      .map((item) => (typeof item === 'function' ? null : publishedForm(item)));
  }
  if (isObject(value))
    return Object.fromEntries(
      Object.entries(value)
        .filter(([, inner]) => typeof inner !== 'function')
        .map(([key, inner]) => [key, publishedForm(inner)]),
    );
  return value;
}

/** The recorded calls against the out, both in their published form. */
function compareOut(
  effects: Flow.StepEffect[],
  example: Flow.StepExample,
): string | undefined {
  if (
    example.out === undefined ||
    isEqual(publishedForm(effects), publishedForm(example.out))
  )
    return undefined;
  return `out differs: expected ${show(example.out)}, got ${show(effects)}`;
}

/** Common options of every kind. */
export interface RunOptions {
  /** The step's settings, pure JSON. */
  settings?: Record<string, unknown>;
  /** The package's examples env (`examples.env`: `push` and `simulation`). */
  env?: Record<string, unknown>;
}

export interface DestinationRunOptions extends RunOptions {
  /** Further destination config (consent, batch, mapping, loadScript). */
  config?: Partial<Destination.Config>;
  /** R3: the standard events the destination maps. */
  claims?: StandardEventName[];
  /** A web destination's page: `page` from `@walkeros/web-core/dev`. */
  page?: Flow.StepPage;
}

export interface TransformerRunOptions extends RunOptions {
  config?: Partial<Transformer.Config>;
}

export interface StoreRunOptions extends RunOptions {
  config?: Partial<Store.Config>;
}

export interface SourceRunOptions extends RunOptions {
  config?: Partial<Source.Config>;
  /** The package's `createTrigger`, which feeds an example's `in`. */
  createTrigger?: Trigger.CreateFn;
  /** A web source's page: `page` from `@walkeros/web-core/dev`. */
  page?: Flow.StepPage;
}

/** The setup of an example's run: the run's own with the example's applied. */
function setupOf(
  example: Flow.StepExample,
  options: RunOptions & { config?: object; page?: Flow.StepPage },
  mapping?: Mapping.Rules,
): Setup {
  const respond = example.respond;
  const { settings, config } = applyExample(example, options.settings, {
    ...options.config,
  });
  if (mapping) config.mapping = mapping;
  if (respond?.error === 'timeout' && config.timeout === undefined)
    config.timeout = RUN_TIMEOUT;
  return {
    settings,
    config,
    env: readEnv(options.env),
    page: options.page,
    answers: () => answerOf(respond),
    envAnswers: () => envAnswerOf(respond),
  };
}

/**
 * The keys a `walker consent` example revokes (sets to `false`). An example
 * without any is not a revoke example.
 */
export function revokedKeys(example: Flow.StepExample): string[] {
  if (example.command !== 'consent' || !isObject(example.in)) return [];
  return Object.entries(example.in)
    .filter(([, value]) => value === false)
    .map(([key]) => key);
}

/**
 * An init example (no `in`, no `command`): the destination starts with the
 * example's settings and config, and its `out` is the calls init makes, its
 * `outcome` what init reports. A destination that is not initialized after
 * startFlow gets its first event, one that grants its consent gate.
 */
async function checkInitExample(
  step: Destination.Instance<Destination.TypesGeneric>,
  example: Flow.StepExample,
  options: DestinationRunOptions,
): Promise<string[]> {
  const thrown: unknown[] = [];
  const setup: Setup = {
    ...setupOf(example, options),
    initError: (error) => thrown.push(error),
  };
  const gate = setup.config?.consent ?? step.config.consent;
  const consent = isObject(gate)
    ? Object.fromEntries(Object.keys(gate).map((key) => [key, true]))
    : {};
  const session = await openDestination(step, setup);
  const initialized = () =>
    session.collector.destinations[STEP_ID]?.config.init === true;
  try {
    if (!thrown.length && !initialized())
      await session.run({ event: { ...getEvent('page view'), consent } });
    const problems: string[] = [];
    const out = compareOut(session.initEffects(), example);
    if (out) problems.push(out);
    const reason = thrown.length ? toFailureReason(thrown[0]) : undefined;
    if (!reason && !initialized())
      problems.push('the destination did not initialize');
    const outcome = compareOutcome(
      reason && {
        status: 'failed',
        code: reason.code,
        retryable: reason.retryable,
      },
      example.outcome,
    );
    if (outcome) problems.push(outcome);
    return problems;
  } finally {
    await session.close();
  }
}

/** Run one destination example; its problems, empty when it holds. */
export async function checkDestinationExample(
  step: Destination.Instance<Destination.TypesGeneric>,
  example: Flow.StepExample,
  options: DestinationRunOptions,
): Promise<string[]> {
  if (example.in === undefined && !example.command)
    return checkInitExample(step, example, options);
  const input = inputOf(example);
  if (typeof input === 'string') return [input];
  const setup = setupOf(example, options, mappingOf(example, input));

  // A revoke runs as a revocation happens: the destination is gated on the
  // revoked keys and granted them first; only the revoke's own effects
  // count, the grant's stay out like the init's.
  const revoked = revokedKeys(example);
  const grant = Object.fromEntries(revoked.map((key) => [key, true]));
  if (revoked.length) setup.config = { ...setup.config, consent: grant };

  const session = await openDestination(step, setup);
  try {
    const granted = revoked.length
      ? await session.run({ command: 'consent', data: grant })
      : undefined;
    const { result, effects } = await session.run(input);
    const problems: string[] = [];
    const out = compareOut(effects, example);
    if (out) problems.push(out);
    // The grant must not revoke: its calls never equal the revoke's out.
    if (granted && example.out?.length && isEqual(granted.effects, example.out))
      problems.push(
        `the grant makes the revoke's calls (${show(example.out)}): it must not revoke`,
      );
    const outcome = compareOutcome(outcomeOf(result), example.outcome);
    if (outcome) problems.push(outcome);
    return problems;
  } finally {
    await session.close();
  }
}

async function checkTransformerExample(
  step: Transformer.Init<Transformer.TypesGeneric>,
  example: Flow.StepExample,
  options: TransformerRunOptions,
): Promise<string[]> {
  if (!isEvent(example.in))
    return ['its in is not an event (an object with a name)'];
  const session = await openTransformer(step, setupOf(example, options));
  try {
    const { result, effects } = await session.run({ event: example.in });
    const problems: string[] = [];
    const out = compareOut(effects, example);
    if (out) problems.push(out);
    const outcome = compareOutcome(outcomeOf(result), example.outcome);
    if (outcome) problems.push(outcome);
    return problems;
  } finally {
    await session.close();
  }
}

async function checkStoreExample(
  step: Store.Init<Store.TypesGeneric>,
  example: Flow.StepExample,
  options: StoreRunOptions,
): Promise<string[]> {
  if (!isStoreOperation(example.in))
    return ['its in is not a store operation ({ operation, key, value? })'];
  const session = await openStore(step, setupOf(example, options));
  try {
    let effect: Flow.StepEffect;
    try {
      effect = await runStoreOperation(session, example.in);
    } catch (error) {
      const code = error instanceof StepError ? error.code : 'transport';
      const outcome = compareOutcome(
        { status: 'failed', code },
        example.outcome,
      );
      return outcome ? [outcome] : [];
    }
    const problems: string[] = [];
    const out = compareOut([effect], example);
    if (out) problems.push(out);
    const outcome = compareOutcome(undefined, example.outcome);
    if (outcome) problems.push(outcome);
    return problems;
  } finally {
    await session.close();
  }
}

/** The config a source's createTrigger starts, events captured at the end. */
export function sourceConfig(
  step: Source.Init<Source.TypesGeneric>,
  options: SourceRunOptions,
  captured: Flow.StepEffect[],
  logs: LogLine[],
  settings: unknown = options.settings,
): Collector.InitConfig {
  const env = readEnv(options.env);
  const terminus: Collector.PushFn = async (event) => {
    captured.push(['elb', event]);
    return { ok: true };
  };
  return {
    logger: {
      level: 'DEBUG',
      handler: (level, message, context, scope) => {
        logs.push({ level, message, context, scope });
      },
    },
    sources: {
      [STEP_ID]: {
        code: step,
        config: {
          ...options.config,
          ...(settings !== undefined ? { settings } : {}),
        },
        ...(env ? { env: env.push } : {}),
        terminus,
      },
    },
  };
}

/**
 * Run `fn` on a web step's page, its requests answered at the boundary and
 * its scripts removed after it; without a page it runs as is.
 */
export async function onPage<R>(
  page: Flow.StepPage | undefined,
  fn: () => Promise<R>,
): Promise<R> {
  if (!page) return fn();
  const boundary = installBoundary(undefined, page);
  try {
    return await fn();
  } finally {
    boundary.restore();
  }
}

async function checkSourceExample(
  step: Source.Init<Source.TypesGeneric>,
  example: Flow.StepExample,
  options: SourceRunOptions,
): Promise<string[]> {
  const { createTrigger } = options;
  if (!createTrigger)
    return ['sources run through the package createTrigger: pass it'];
  const { settings, config } = applyExample(example, options.settings, {
    ...options.config,
  });
  return onPage(options.page, async () => {
    const captured: Flow.StepEffect[] = [];
    const instance = await createTrigger(
      sourceConfig(step, { ...options, config }, captured, [], settings),
    );
    try {
      await instance.trigger(
        example.trigger?.type,
        example.trigger?.options,
      )(example.in);
      const out = compareOut(captured, example);
      return out ? [out] : [];
    } finally {
      await instance.flow?.collector.command('shutdown');
    }
  });
}

/**
 * R1, R3, R6: each claimed standard event has a public example (looked up
 * by its event name) that starts from the pinned `getEvent(name)`, and each
 * public event example is claimed.
 */
export function checkClaims(
  examples: Flow.StepExamples,
  claims: StandardEventName[],
): string[] {
  const problems: string[] = [];
  const publicEvents = Object.entries(examples).filter(
    ([, example]) =>
      example.public !== false && !example.command && isEvent(example.in),
  );

  for (const claim of claims) {
    const found = publicEvents.find(
      ([, example]) => isEvent(example.in) && example.in.name === claim,
    );
    if (!found) {
      problems.push(`claim ${claim}: no public example for it`);
      continue;
    }
    const [name, example] = found;
    if (isEvent(example.in) && example.in.id !== getEvent(claim).id)
      problems.push(
        `claim ${claim}: example ${name} does not start from getEvent('${claim}')`,
      );
  }

  for (const [name, example] of publicEvents) {
    const eventName = isEvent(example.in) ? example.in.name : undefined;
    if (!claims.some((claim) => claim === eventName))
      problems.push(`example ${name}: ${eventName} is public but not claimed`);
  }

  return problems;
}

export type RunArgs =
  | [
      'destination',
      Destination.Instance<Destination.TypesGeneric>,
      Flow.StepExamples,
      DestinationRunOptions,
    ]
  | [
      'transformer',
      Transformer.Init<Transformer.TypesGeneric>,
      Flow.StepExamples,
      TransformerRunOptions,
    ]
  | [
      'store',
      Store.Init<Store.TypesGeneric>,
      Flow.StepExamples,
      StoreRunOptions,
    ]
  | [
      'source',
      Source.Init<Source.TypesGeneric>,
      Flow.StepExamples,
      SourceRunOptions,
    ];

/** The arguments as given: the options are optional. */
type RunArgsGiven =
  | [
      'destination',
      Destination.Instance<Destination.TypesGeneric>,
      Flow.StepExamples,
      DestinationRunOptions?,
    ]
  | [
      'transformer',
      Transformer.Init<Transformer.TypesGeneric>,
      Flow.StepExamples,
      TransformerRunOptions?,
    ]
  | [
      'store',
      Store.Init<Store.TypesGeneric>,
      Flow.StepExamples,
      StoreRunOptions?,
    ]
  | [
      'source',
      Source.Init<Source.TypesGeneric>,
      Flow.StepExamples,
      SourceRunOptions?,
    ];

function complete(args: RunArgsGiven): RunArgs {
  switch (args[0]) {
    case 'destination':
      return ['destination', args[1], args[2], args[3] ?? {}];
    case 'transformer':
      return ['transformer', args[1], args[2], args[3] ?? {}];
    case 'store':
      return ['store', args[1], args[2], args[3] ?? {}];
    case 'source':
      return ['source', args[1], args[2], args[3] ?? {}];
  }
}

async function checkExample(
  args: RunArgs,
  example: Flow.StepExample,
): Promise<string[]> {
  switch (args[0]) {
    case 'destination':
      return checkDestinationExample(args[1], example, args[3]);
    case 'transformer':
      return checkTransformerExample(args[1], example, args[3]);
    case 'store':
      return checkStoreExample(args[1], example, args[3]);
    case 'source':
      return checkSourceExample(args[1], example, args[3]);
  }
}

/**
 * Every function in a value replaced by `map`; arrays and plain objects are
 * copied on the way, every other value stays as it is.
 */
function mapCode(value: unknown, map: (fn: unknown) => unknown): unknown {
  if (typeof value === 'function') return map(value);
  if (Array.isArray(value)) return value.map((item) => mapCode(item, map));
  if (isObject(value))
    return Object.fromEntries(
      Object.entries(value).map(([key, inner]) => [key, mapCode(inner, map)]),
    );
  return value;
}

/**
 * An example with every function in it replaced by `map`: in `in`,
 * `mapping`, `settings`, `config`, `trigger.options` and `respond.body`, the
 * fields whose type holds one. `out` is compared as a literal, where a
 * function never holds.
 */
function mapExampleCode(
  example: Flow.StepExample,
  map: (fn: unknown) => unknown,
): Flow.StepExample {
  const mapped: Flow.StepExample = { ...example };
  if ('in' in example) mapped.in = mapCode(example.in, map);
  if ('mapping' in example) mapped.mapping = mapCode(example.mapping, map);
  if ('settings' in example) mapped.settings = mapCode(example.settings, map);
  if ('config' in example) mapped.config = mapCode(example.config, map);
  if (example.trigger)
    mapped.trigger = {
      ...example.trigger,
      options: mapCode(example.trigger.options, map),
    };
  if (example.respond)
    mapped.respond = {
      ...example.respond,
      body: mapCode(example.respond.body, map),
    };
  return mapped;
}

/** A function that records what it throws or rejects with, then rethrows. */
function recording(fn: unknown, thrown: unknown[]): unknown {
  if (typeof fn !== 'function') return fn;
  return function (this: unknown, ...args: unknown[]): unknown {
    try {
      const result: unknown = Reflect.apply(fn, this, args);
      return result instanceof Promise
        ? result.catch((error: unknown) => {
            thrown.push(error);
            throw error;
          })
        : result;
    } catch (error) {
      thrown.push(error);
      throw error;
    }
  };
}

/**
 * A function as `walkerOS.json` publishes it (the build's `toSerializable`),
 * evaluated again by `new Function`: in the global scope, with no module
 * scope and no closure, so code that needs an import or an outer variable
 * fails here instead of in a user's flow.
 */
function revive(fn: unknown): { fn: unknown } | { error: string } {
  const published: unknown = JSON.parse(JSON.stringify(toSerializable(fn)));
  if (!isObject(published) || typeof published.$code !== 'string')
    return { error: 'it does not serialize to $code' };
  try {
    const revived: unknown = new Function(`return (${published.$code});`)();
    return typeof revived === 'function'
      ? { fn: revived }
      : { error: `its $code is not a function: ${published.$code}` };
  } catch (error) {
    return { error: `its $code does not evaluate: ${getErrorMessage(error)}` };
  }
}

/** An example's run as published: what fails, or its problems. */
type AsPublished = { fails: string[] } | { problems: string[] };

/** What published code threw; a name it cannot resolve gets the reason. */
function thrownBy(error: unknown): string {
  const message = getErrorMessage(error);
  return error instanceof Error && error.name === 'ReferenceError'
    ? `${message} (a function in a published example can use only its parameters and standard globals)`
    : message;
}

/**
 * Run an example as `walkerOS.json` publishes it, every function in it
 * revived (`revive`). When it fails or one of its functions throws, it runs
 * from source too: a throw the source run does not make, or a failure where
 * the source run holds, is a published failure. Every `$code` is evaluated,
 * so pass only a package's own examples, never untrusted input.
 */
async function runAsPublished(
  args: RunArgs,
  example: Flow.StepExample,
): Promise<AsPublished> {
  const unrevived: string[] = [];
  const thrown: unknown[] = [];
  let code = 0;
  const published = mapExampleCode(example, (fn) => {
    code++;
    const revived = revive(fn);
    if ('fn' in revived) return recording(revived.fn, thrown);
    unrevived.push(revived.error);
    return fn;
  });
  if (unrevived.length) return { fails: unrevived };
  if (!code) return { problems: await checkExample(args, example) };

  let problems: string[] | undefined;
  let error: unknown;
  try {
    problems = await checkExample(args, published);
  } catch (caught) {
    error = caught;
  }
  if (problems && !problems.length && !thrown.length) return { problems };

  const thrownFromSource: unknown[] = [];
  const fromSource = await checkExample(
    args,
    mapExampleCode(example, (fn) => recording(fn, thrownFromSource)),
  );
  if (!problems) return { fails: [thrownBy(error)] };
  const known = thrownFromSource.map(getErrorMessage);
  const unseen = thrown.find(
    (thrownError) => !known.includes(getErrorMessage(thrownError)),
  );
  if (unseen !== undefined) return { fails: [thrownBy(unseen)] };
  if (!fromSource.length && problems.length) return { fails: problems };
  // Not a published failure: the example's own problems, from source.
  return { problems: fromSource };
}

/** An example's problems as published, each naming the example. */
function namedProblems(name: string, run: AsPublished): string[] {
  return 'fails' in run
    ? run.fails.map((fail) => `example ${name}: published code fails: ${fail}`)
    : run.problems.map((problem) => `example ${name}: ${problem}`);
}

/**
 * Every published failure of a step's examples (`runAsPublished`), for the
 * conformance kit, and every example whose run throws in the kit's setup.
 * With `every`, an example's own problems too (its out or outcome differs);
 * without, they are its own runExamples test's to report.
 */
export async function publishedProblems(
  args: RunArgs,
  every = false,
): Promise<string[]> {
  const problems: string[] = [];
  for (const [name, example] of Object.entries(args[2])) {
    try {
      const run = await runAsPublished(args, example);
      if (every || 'fails' in run) problems.push(...namedProblems(name, run));
    } catch (error) {
      problems.push(
        `example ${name}: its run throws: ${getErrorMessage(error)}`,
      );
    }
  }
  return problems;
}

/**
 * Run every example of a step through a real collector, as `walkerOS.json`
 * publishes it (`runAsPublished`), and compare its `out` (in its published
 * form, `publishedForm`) and `outcome`. Resolves when every example holds;
 * otherwise rejects with one error naming each failing example.
 */
export function runExamples<T extends Destination.TypesGeneric>(
  kind: 'destination',
  step: Destination.Instance<T>,
  examples: Flow.StepExamples,
  options?: DestinationRunOptions,
): Promise<void>;
export function runExamples<T extends Transformer.TypesGeneric>(
  kind: 'transformer',
  step: Transformer.Init<T>,
  examples: Flow.StepExamples,
  options?: TransformerRunOptions,
): Promise<void>;
export function runExamples<T extends Store.TypesGeneric>(
  kind: 'store',
  step: Store.Init<T>,
  examples: Flow.StepExamples,
  options?: StoreRunOptions,
): Promise<void>;
export function runExamples<T extends Source.TypesGeneric>(
  kind: 'source',
  step: Source.Init<T>,
  examples: Flow.StepExamples,
  options?: SourceRunOptions,
): Promise<void>;
export async function runExamples(...given: RunArgsGiven): Promise<void> {
  const args = complete(given);
  const problems: string[] = [];

  if (args[0] === 'destination' && args[3].claims)
    problems.push(...checkClaims(args[2], args[3].claims));

  for (const [name, example] of Object.entries(args[2])) {
    if (example.respond?.error === 'timeout' && timersAreFake())
      throw new Error(
        `example ${name} waits for a timeout: call jest.useRealTimers() first`,
      );
    problems.push(...namedProblems(name, await runAsPublished(args, example)));
  }

  if (problems.length) throw new Error(problems.join('\n'));
}
