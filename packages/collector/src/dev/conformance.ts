import type {
  Collector,
  Destination,
  Flow,
  Source,
  Store,
  Transformer,
  Trigger,
  WalkerOS,
} from '@walkeros/core';
import type { JSONSchema } from '@walkeros/core/dev';
import {
  applyExample,
  composeQuickstart,
  MINIMAL_EXAMPLE_FILE,
  packageMetaOf,
} from '@walkeros/core/dev';
import { getEvent, isObject, Level, StepError, stepId } from '@walkeros/core';
import type { Boundary, EnvAnswer } from './boundary';
import { macrotask } from './boundary';
import type {
  ExamplesEnv,
  LogLine,
  RunArgs,
  Session,
  Setup,
  Step,
  StoreOperation,
} from './runExamples';
import {
  checkDestinationExample,
  isEqual,
  isEvent,
  isStoreOperation,
  mappingOf,
  onPage,
  openDestination,
  openSource,
  openStore,
  openTransformer,
  outcomeOf,
  publishedProblems,
  readEnv,
  revokedKeys,
  RUN_TIMEOUT,
  runExamples,
  runStoreOperation,
  show,
  sourceConfig,
  STEP_ID,
  timersAreFake,
} from './runExamples';
import { vendorFactsProblem } from './vendorFacts';

/**
 * The conformance kit: the checks of the step contract (items 1 to 13), run
 * on a real collector with the boundary under the kit's control.
 * Each package declares one profile; the profile, not the package, decides
 * which checks run, so no package skips a check of its own.
 */

/** The boundary a package's step talks to, which decides its checks. */
export type Profile =
  | 'http'
  | 'sdk-env'
  | 'web-sdk'
  | 'vendor-global'
  | 'socket'
  | 'transformer'
  | 'source';

export interface ConformanceOptions {
  profile: Profile;
  examples: Flow.StepExamples;
  /**
   * The settings schema (JSON Schema): its properties, `required`, and
   * `anyOf`/`oneOf` alternatives for a "one of these" rule (item 4).
   */
  schema: JSONSchema;
  /** Minimal valid settings, pure JSON. */
  settings: Record<string, unknown>;
  /** The package directory; item 6 scans `<root>/src`. */
  root: string;
  /** The examples env (`examples.env`) where the boundary is the SDK client. */
  env?: Record<string, unknown>;
  /** Settings forwarded into an SDK as a whole (read, never named in src). */
  passThrough?: string[];
  /** Sources: the package's `createTrigger`, which feeds the examples. */
  createTrigger?: Trigger.CreateFn;
  /**
   * The page a web step runs on: `page` from `@walkeros/web-core/dev`. The
   * browser profiles (`web-sdk`, `vendor-global`) require it.
   */
  page?: Flow.StepPage;
  /**
   * Destinations: the package's minimal example (`examples.minimal`). Item
   * 12 starts the step with the settings and config `composeQuickstart`
   * composes from it and the package's `$meta` (from `<root>/package.json`),
   * pushes the public success examples without their own mapping, and
   * requires one delivered.
   */
  minimal?: Flow.MinimalExample;
  /** A package with several exports: the export this step is. */
  exportName?: string;
  /**
   * A package with several exports: its `exportExamples`. Item 12 reads the
   * step's minimal example there and requires one for every export.
   */
  exportExamples?: Record<string, { minimal?: Flow.MinimalExample }>;
  /**
   * Destinations: the reason the package publishes no minimal example. Its
   * docs page then keeps a hand-written setup.
   */
  withoutMinimal?: string;
  /**
   * Destinations: problems known to fail until their fix lands, each the kit
   * item and the example its problem names (`'*'` for the problems of that
   * item that name none). A listed problem does not fail the run; an entry
   * whose problem no longer occurs does, and so does every unlisted problem.
   */
  pending?: Array<{ item: number; example: string }>;
}

/** Every failed check of one conformance run: `items` lists their numbers. */
export class ConformanceError extends Error {
  items: number[];

  constructor(failures: Array<[number, string]>) {
    super(
      failures.map(([item, problem]) => `item ${item}: ${problem}`).join('; '),
    );
    this.name = 'ConformanceError';
    this.items = failures.map(([item]) => item);
    Object.setPrototypeOf(this, new.target.prototype);
  }
}

/** The checks each profile runs. */
const PROFILE_ITEMS: Record<Profile, number[]> = {
  http: [1, 2, 3, 4, 5, 6, 7, 9, 10],
  'sdk-env': [1, 2, 3, 4, 5, 6, 7, 9, 10],
  // A web SDK starts in init at page load on purpose (autocapture, recording).
  'web-sdk': [1, 2, 3, 4, 6, 7, 9, 10],
  'vendor-global': [1, 2, 4, 6, 7, 8, 10],
  socket: [1, 2, 3, 4, 5, 6, 7, 9],
  transformer: [1, 2, 4, 5, 6, 7, 10],
  source: [1, 4, 5, 6, 7],
};

/** The value item 7 plants in an event and the boundary echoes on failure. */
const CANARY = 'kit-canary-5f9e2c1a';

/**
 * The ingest of item 12's server runs: the two keys the `flow-complete.json`
 * Express ingest maps (`/flows/server/sources/express/config/ingest/map`)
 * that server destinations read by default.
 */
const KIT_INGEST = {
  ip: '203.0.113.7',
  userAgent:
    'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
};

/** Failure codes that mean the step did not start with its settings. */
const NOT_STARTED = ['config', 'not-ready'];

/** A list holds one problem per entry, so a pending entry matches each. */
type Problem = string | string[] | undefined;

/** A success event example: an event, no declared outcome or failure answer. */
interface EventExample {
  name: string;
  example: Flow.StepExample;
  event: WalkerOS.DeepPartialEvent;
}

interface Context {
  profile: Profile;
  options: ConformanceOptions;
  env?: ExamplesEnv;
  /** Env the run uses: the examples env except where the profile has none. */
  runEnv?: ExamplesEnv;
  schemaKeys: string[];
  requires: Requirements;
  events: EventExample[];
  /** The first success event example that sends something. */
  primary?: EventExample;
}

/** Whether an example's rule skips the default call (`silent`, `ignore`). */
const quiet = (example: Flow.StepExample) =>
  isObject(example.mapping) &&
  (example.mapping.silent === true || example.mapping.ignore === true);

/** Whether an example sends something: its declared out, else its rule. */
const sends = (example: Flow.StepExample) =>
  Array.isArray(example.out) ? example.out.length > 0 : !quiet(example);

function contextOf(options: ConformanceOptions): Context {
  const env = readEnv(options.env);
  const properties = options.schema.properties;
  const events: EventExample[] = [];
  for (const [name, example] of Object.entries(options.examples)) {
    if (example.command || example.outcome || example.respond) continue;
    if (isEvent(example.in)) events.push({ name, example, event: example.in });
  }
  const primary = events.find(({ example }) => sends(example));
  return {
    profile: options.profile,
    options,
    env,
    runEnv: options.profile === 'http' ? undefined : env,
    schemaKeys: isObject(properties) ? Object.keys(properties) : [],
    requires: requirementsOf(options.schema),
    events,
    primary: primary ?? events[0],
  };
}

const errorsIn = (logs: LogLine[]) =>
  logs.filter((line) => line.level === Level.ERROR).length;

/**
 * ERROR lines of the cause under test (item 2), from their structured
 * context: the cause log's line for the step and that code, plus every line
 * that does not come from the cause log (it always writes a `step`), so a
 * step's own report of the failure counts, coded or not. Cause-log lines of
 * other causes do not count.
 */
function causeLines(logs: LogLine[], code: string): number {
  const step = stepId('destination', STEP_ID);
  return logs.filter(
    ({ level, context }) =>
      level === Level.ERROR &&
      (typeof context.step !== 'string' ||
        (context.step === step && context.code === code)),
  ).length;
}

function textOf(value: unknown): string {
  if (typeof value === 'string') return value;
  if (value instanceof Error) return value.message;
  try {
    return JSON.stringify(value) ?? '';
  } catch {
    return String(value);
  }
}

/** Escape a key for a word-boundary match. */
function wordIn(text: string, word: string): boolean {
  const escaped = word.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  return new RegExp(`\\b${escaped}\\b`).test(text);
}

function stepError(error: unknown): StepError | undefined {
  return error instanceof StepError ? error : undefined;
}

/**
 * What a settings schema requires: keys it always requires (top-level
 * `required`), and groups of alternatives (`anyOf`/`oneOf`, also inside
 * `allOf`) of which at least one branch must hold. A branch's keys are its
 * `required` names, as dotted paths where the named property requires keys
 * of its own (`ga4.measurementId`).
 */
interface Requirements {
  keys: string[];
  alternatives: string[][][];
}

function stringsOf(value: unknown): string[] {
  return Array.isArray(value)
    ? value.filter((item): item is string => typeof item === 'string')
    : [];
}

function propertyOf(properties: unknown, key: string): unknown {
  return isObject(properties) ? properties[key] : undefined;
}

/** The keys a schema node requires, nested `required` as dotted paths. */
function requiredPaths(
  node: unknown,
  properties: unknown,
  prefix = '',
  depth = 0,
): string[] {
  if (!isObject(node) || depth > 5) return [];
  return stringsOf(node.required).flatMap((name) => {
    const path = prefix ? `${prefix}.${name}` : name;
    const child =
      propertyOf(node.properties, name) ?? propertyOf(properties, name);
    const inner = requiredPaths(child, undefined, path, depth + 1);
    return inner.length ? inner : [path];
  });
}

function requirementsOf(schema: JSONSchema): Requirements {
  const alternatives: string[][][] = [];
  const collect = (node: unknown) => {
    if (!isObject(node)) return;
    for (const branches of [node.anyOf, node.oneOf]) {
      if (!Array.isArray(branches) || !branches.length) continue;
      const keys = branches.map((branch) =>
        requiredPaths(branch, schema.properties),
      );
      // A branch that requires nothing lets {} pass: nothing is required.
      if (keys.every((branch) => branch.length)) alternatives.push(keys);
    }
    if (Array.isArray(node.allOf)) node.allOf.forEach(collect);
  };
  collect(schema);
  return { keys: stringsOf(schema.required), alternatives };
}

const requiresSomething = ({ keys, alternatives }: Requirements) =>
  keys.length > 0 || alternatives.length > 0;

/** The requirements as words for a message: `a, b and c or d`. */
function describeRequired({ keys, alternatives }: Requirements): string {
  return [
    ...keys,
    ...alternatives.map((branches) =>
      branches.map((branch) => branch.join(' and ')).join(' or '),
    ),
  ].join(', ');
}

/** Problems of what init threw with `settings: {}` (item 4). */
function notReadyProblem(ctx: Context, thrown: unknown[]): Problem {
  const { requires } = ctx;
  if (!requiresSomething(requires)) {
    const failed = thrown.map(stepError).find((error) => error);
    return failed && NOT_STARTED.includes(failed.code)
      ? `fails ${failed.code} with settings {} although the schema requires nothing`
      : undefined;
  }
  const naming = describeRequired(requires);
  if (!thrown.length)
    return `init does not throw with settings {}: it must throw a StepError naming ${naming}`;
  const error = stepError(thrown[0]);
  if (!error)
    return `init throws a plain error with settings {}: throw a StepError with code config naming ${naming}`;
  if (error.code !== 'config')
    return `init throws code ${error.code} with settings {}: the code is config`;
  const { message } = error;
  const missing = requires.keys.filter((key) => !wordIn(message, key));
  if (missing.length)
    return `the init error does not name the required ${missing.join(', ')}`;
  for (const branches of requires.alternatives) {
    const unnamed = branches.find(
      (branch) => !branch.some((key) => wordIn(message, key)),
    );
    if (unnamed)
      return `the init error names no key of the alternative ${unnamed.join(' and ')}`;
  }
  const allowed = new Set([
    ...requires.keys,
    ...requires.alternatives.flat(2).map((path) => path.split('.')[0]),
  ]);
  const extra = ctx.schemaKeys.filter(
    (key) => !allowed.has(key) && wordIn(message, key),
  );
  if (extra.length)
    return `the init error names ${extra.join(', ')}, which the schema does not require`;
  return undefined;
}

/** The failure code a run reports for the step; a queued event has none. */
function failedCode(step: Step): string | undefined {
  const outcome = outcomeOf(step.result);
  return outcome?.status === 'failed' ? outcome.code : undefined;
}

/** A copy of the event with the canary in its data, user and globals. */
function withCanary(
  event: WalkerOS.DeepPartialEvent,
): WalkerOS.DeepPartialEvent {
  return {
    ...event,
    data: { ...event.data, kitCanary: CANARY },
    user: { ...event.user, kitCanary: CANARY },
    globals: { ...event.globals, kitCanary: CANARY },
  };
}

/**
 * The setup a probe runs an example's input with: the run's settings with the
 * example's own settings and config applied, as every run of an example takes
 * them (`applyExample`). A probe's own override goes after it.
 */
function declared(
  example: Flow.StepExample | undefined,
  settings: unknown,
): Setup {
  return applyExample(example ?? {}, settings);
}

/**
 * The settings with the canary in every string setting the step's minimal
 * example names as a secret: a URL stays a URL, a key keeps its prefix.
 */
function withSecretCanary(
  options: ConformanceOptions,
  settings: unknown,
): unknown {
  const minimal =
    options.minimal ??
    (options.exportName
      ? options.exportExamples?.[options.exportName]?.minimal
      : undefined);
  const secrets = Object.keys(minimal?.secrets ?? {});
  if (!isObject(settings)) return settings;
  return Object.fromEntries(
    Object.entries(settings).map(([key, value]) => [
      key,
      secrets.includes(key) && typeof value === 'string'
        ? `${value}${CANARY}`
        : value,
    ]),
  );
}

/** Where the canary leaked: a log line or the reported error text. */
function leaks(logs: LogLine[], step?: Step): string[] {
  const found: string[] = [];
  for (const line of logs)
    if (line.message.includes(CANARY) || textOf(line.context).includes(CANARY))
      found.push(`the log line "${line.message.slice(0, 80)}"`);
  if (step) {
    const { result } = step;
    const texts = [
      result.error,
      result.reason?.message,
      ...Object.values(result.failed ?? {}).flatMap((ref) => [
        ref.reason?.message,
        textOf(ref.error),
      ]),
    ];
    if (texts.some((text) => typeof text === 'string' && text.includes(CANARY)))
      found.push('the reported error message');
  }
  return found;
}

/** Item 6, static half: settings keys no source file mentions. */
async function unreadKeys(ctx: Context): Promise<string[]> {
  const { readdir, readFile } = await import('node:fs/promises');
  const { join } = await import('node:path');
  const skipDirs = ['schemas', 'examples', '__tests__', '__mocks__'];
  const skipFiles = ['schemas.ts', 'hints.ts', 'dev.ts'];

  async function text(dir: string): Promise<string> {
    let content = '';
    for (const entry of await readdir(dir, { withFileTypes: true })) {
      const path = join(dir, entry.name);
      if (entry.isDirectory()) {
        if (!skipDirs.includes(entry.name)) content += await text(path);
      } else if (
        entry.name.endsWith('.ts') &&
        !entry.name.endsWith('.test.ts') &&
        !skipFiles.includes(entry.name)
      )
        content += await readFile(path, 'utf8');
    }
    return content;
  }

  const source = await text(join(ctx.options.root, 'src'));
  const passThrough = ctx.options.passThrough ?? [];
  return ctx.schemaKeys.filter(
    (key) => !passThrough.includes(key) && !wordIn(source, key),
  );
}

/** Item 6, both halves, from the keys the runs read. */
async function settingsProblem(
  ctx: Context,
  reads: Set<string>,
): Promise<Problem> {
  const problems: string[] = [];
  const unread = await unreadKeys(ctx);
  if (unread.length)
    problems.push(`no source reads the schema key(s) ${unread.join(', ')}`);
  const unknown = [...reads].filter((key) => !ctx.schemaKeys.includes(key));
  if (unknown.length)
    problems.push(`reads ${unknown.join(', ')}, which the schema lacks`);
  for (const [name, { settings }] of Object.entries(ctx.options.examples)) {
    const keys = isObject(settings) ? Object.keys(settings) : [];
    const extra = keys.filter((key) => !ctx.schemaKeys.includes(key));
    if (extra.length)
      problems.push(
        `example ${name} sets settings ${extra.join(', ')}, which the schema lacks`,
      );
  }
  const forwarded = (ctx.options.passThrough ?? []).filter(
    (key) => !reads.has(key),
  );
  if (forwarded.length)
    problems.push(
      `passThrough ${forwarded.join(', ')} is never forwarded in an example`,
    );
  return problems.length ? problems : undefined;
}

function pureJson(settings: Record<string, unknown>): boolean {
  try {
    return isEqual(JSON.parse(JSON.stringify(settings)), settings);
  } catch {
    return false;
  }
}

/** The failures item 2 answers at the fetch boundary, one run each. */
const failureAnswers: Array<{ label: string; answer: Flow.StepAnswer }> = [
  { label: 'HTTP 500', answer: { status: 500, body: { error: 'busy' } } },
  { label: 'a network error', answer: { error: 'network' } },
  { label: 'a timeout', answer: { error: 'timeout' } },
];

/** The failures item 2 answers at the SDK boundary, one run each. */
const failureEnvAnswers: Array<{ label: string; answer: EnvAnswer }> = [
  {
    label: 'a rejected SDK call',
    answer: { kind: 'reject', error: new Error('Connection refused') },
  },
  { label: 'an SDK call that never settles', answer: { kind: 'hang' } },
];

/* ------------------------------------------------------------------------ */
/* Destinations                                                              */
/* ------------------------------------------------------------------------ */

type DestinationStep = Destination.Instance<Destination.TypesGeneric>;

interface DestinationRun extends Step {
  /** Every log line of the session, from startFlow through the run. */
  sessionLogs: LogLine[];
  initCalls: number;
  scripts: { marked: number; unmarked: number };
  dlq: WalkerOS.Event[];
  status?: Collector.DestinationStatus;
  /** Requests still open after a timed-out push had RUN_TIMEOUT to abort them. */
  open: number;
}

async function stillOpen(boundary: Boundary): Promise<number> {
  const until = Date.now() + RUN_TIMEOUT;
  while (boundary.pending() && Date.now() < until) await macrotask();
  return boundary.pending();
}

/**
 * Open, run one event, collect what the kit reads, close. A `grant` is a
 * `walker consent` run first in the same session; its effects stay out.
 */
async function runDestination(
  step: DestinationStep,
  ctx: Context,
  target: EventExample,
  setup: Setup,
  event: WalkerOS.DeepPartialEvent = target.event,
  ingest?: Record<string, unknown>,
  grant?: WalkerOS.Consent,
): Promise<DestinationRun> {
  const mapping = mappingOf(target.example, { event: target.event });
  const session = await openDestination(step, {
    env: ctx.runEnv,
    page: ctx.options.page,
    ...setup,
    config: {
      timeout: RUN_TIMEOUT,
      ...setup.config,
      ...(mapping ? { mapping } : {}),
    },
  });
  try {
    if (grant) await session.run({ command: 'consent', data: grant });
    const run = await session.run({ event, ingest });
    const open =
      failedCode(run) === 'timeout' ? await stillOpen(session.boundary) : 0;
    return {
      ...run,
      open,
      sessionLogs: [...session.logs],
      initCalls: session.initCalls(),
      scripts: session.scripts(),
      dlq: (session.collector.destinations[STEP_ID]?.dlq ?? []).map(
        ([queued]) => queued,
      ),
      status: session.collector.status.destinations[STEP_ID],
    };
  } finally {
    await session.close();
  }
}

/** One problem per failure answer that is not reported as the contract says. */
function reportProblem(label: string, run: DestinationRun): Problem {
  const reason = run.result.failed?.[STEP_ID]?.reason;
  if (!reason || !('retryable' in reason))
    return `${label} is not reported (no failed reason)`;
  if (label === 'HTTP 500' && reason.status !== 500)
    return `${label} is reported without its status`;
  if (!reason.retryable) return `${label} is reported as not retryable`;
  if (!run.dlq.length) return `${label} leaves the DLQ empty`;
  // The whole session: a destination initialized inside startFlow writes
  // its one line there, and the run's retry of the same cause is suppressed.
  const errors = causeLines(run.sessionLogs, reason.code);
  if (errors !== 1)
    return `${label} writes ${errors} ERROR lines for ${reason.code} instead of the collector's one`;
  if (run.open) return 'a timed-out request stays open past config.timeout';
  return undefined;
}

async function destinationItem(
  item: number,
  step: DestinationStep,
  ctx: Context,
): Promise<Problem> {
  const { options, primary } = ctx;
  const base = (target?: EventExample) =>
    declared(target?.example, options.settings);

  switch (item) {
    case 1: {
      if (!pureJson(options.settings)) return 'settings are not pure JSON';
      if (!ctx.events.length) return 'no success event example to run';
      const problems: string[] = [];
      for (const target of ctx.events) {
        const run = await runDestination(step, ctx, target, {
          ...base(target),
          env: undefined,
        });
        const code = failedCode(run);
        if (ctx.profile === 'http') {
          if (code)
            problems.push(`example ${target.name} fails ${code} without env`);
          if (sends(target.example) && !run.effects.length)
            problems.push(
              `example ${target.name} sends no request through fetch, sendBeacon or XMLHttpRequest`,
            );
        } else if (code && NOT_STARTED.includes(code))
          problems.push(`example ${target.name} fails ${code} without env`);
        if (ctx.profile === 'vendor-global' && run.scripts.unmarked)
          problems.push(
            `example ${target.name} inserts a script without loadVendor`,
          );
      }
      return problems.length ? problems : undefined;
    }

    case 2: {
      if (!primary) return 'no success event example to fail';
      if (ctx.profile === 'vendor-global')
        return vendorFailureProblem(step, ctx, primary);
      if (ctx.profile === 'http') {
        for (const { label, answer } of failureAnswers) {
          const run = await runDestination(step, ctx, primary, {
            ...base(primary),
            answers: () => answer,
          });
          const problem = reportProblem(label, run);
          if (problem) return problem;
        }
        return undefined;
      }
      if (!ctx.env) return declaredFailures(step, ctx);
      for (const { label, answer } of failureEnvAnswers) {
        const run = await runDestination(step, ctx, primary, {
          ...base(primary),
          envAnswers: () => answer,
        });
        const problem = reportProblem(label, run);
        if (problem) return problem;
      }
      return undefined;
    }

    case 3: {
      if (!primary) return 'no success event example to run';
      const run = await runDestination(step, ctx, primary, {
        ...base(primary),
        answers: () => ({ late: true }),
        envAnswers: () => ({ kind: 'late' }),
      });
      if (!run.effects.length && !run.pending)
        return 'the example sent nothing to answer late';
      return run.pending
        ? 'the push settled before its request did (a floating send)'
        : undefined;
    }

    case 4: {
      const target = primary ?? {
        name: 'page view',
        example: {},
        event: getEvent('page view'),
      };
      if (requiresSomething(ctx.requires) && !step.init)
        return `checks no settings in init: init must throw a StepError naming ${describeRequired(ctx.requires)}`;
      const thrown: unknown[] = [];
      await runDestination(step, ctx, target, {
        ...base(target),
        settings: {},
        initError: (error) => thrown.push(error),
      });
      return notReadyProblem(ctx, thrown);
    }

    case 5: {
      if (!primary) return 'no success event example to run';
      const run = await runDestination(step, ctx, primary, base(primary));
      return run.initCalls
        ? `init makes ${run.initCalls} request(s) or SDK call(s); init stays offline`
        : undefined;
    }

    case 6: {
      const reads = new Set<string>();
      for (const target of ctx.events)
        await runDestination(step, ctx, target, { ...base(target), reads });
      return settingsProblem(ctx, reads);
    }

    case 7: {
      if (!primary) return 'no success event example to run';
      const event = withCanary(primary.event);
      const ingest = { kitCanary: CANARY };
      const own = base(primary);
      const planted: Setup = {
        ...own,
        settings: withSecretCanary(options, own.settings),
      };
      const found: string[] = [];
      const runs = [
        await runDestination(step, ctx, primary, planted, event, ingest),
        await runDestination(
          step,
          ctx,
          primary,
          {
            ...planted,
            answers: () => ({
              status: 500,
              body: { error: CANARY },
              statusText: CANARY,
            }),
            envAnswers: () => ({
              kind: 'reject',
              error: new Error(`Request failed: ${CANARY}`),
            }),
          },
          event,
          ingest,
        ),
      ];
      for (const run of runs) found.push(...leaks(run.logs, run));
      return found.length
        ? `personal data reaches ${[...new Set(found)].join(', ')}`
        : undefined;
    }

    case 8: {
      // Each revoke runs gated on its revoked keys, granted first (I1).
      const revokes = Object.entries(options.examples).filter(
        ([, example]) => revokedKeys(example).length > 0,
      );
      if (!revokes.length)
        return 'no walker consent revoke example (its out is the vendor consent call, or [] with a description)';
      const problems: string[] = [];
      for (const [name, example] of revokes) {
        if (!Array.isArray(example.out)) {
          problems.push(
            `example ${name} declares no out (the vendor consent call, or [] with a description)`,
          );
          continue;
        }
        if (example.out.length === 0 && !example.description)
          problems.push(
            `example ${name}: out [] needs a description saying why no consent call is needed`,
          );
        for (const problem of await checkDestinationExample(step, example, {
          settings: options.settings,
          env: options.env,
          page: options.page,
        }))
          problems.push(`example ${name}: ${problem}`);
      }
      return problems.length ? problems : undefined;
    }

    case 9:
      return batchProblem(step, ctx);

    case 10:
      return strippedProblem(
        ctx,
        async (target, event) => {
          const run = await runDestination(
            step,
            ctx,
            target,
            base(target),
            event,
          );
          return {
            step: run,
            delivered:
              Boolean(run.result.done?.[STEP_ID]) && !run.effects.length,
          };
        },
        (example) =>
          checkDestinationExample(step, example, {
            settings: options.settings,
            env: ctx.runEnv ? options.env : undefined,
            page: options.page,
          }),
      );

    case 11: {
      const silent = Object.entries(options.examples).filter(
        ([, example]) =>
          example.public === false &&
          isObject(example.mapping) &&
          example.mapping.silent === true,
      );
      if (!silent.length)
        return 'no public: false example with a silent: true rule';
      const problems: string[] = [];
      for (const [name, example] of silent) {
        if (!Array.isArray(example.out)) {
          problems.push(
            `example ${name} declares no out (the calls the rule settings describe, usually [])`,
          );
          continue;
        }
        for (const problem of await checkDestinationExample(step, example, {
          settings: options.settings,
          env: ctx.runEnv ? options.env : undefined,
          page: options.page,
        }))
          problems.push(`example ${name}: ${problem}`);
      }
      return problems.length ? problems : undefined;
    }

    case 12:
      return minimalProblem(step, ctx);
  }
  return undefined;
}

/** Whether a dotted settings path (`ga4.measurementId`) holds a value. */
function hasPath(settings: unknown, path: string): boolean {
  let node = settings;
  for (const key of path.split('.')) {
    if (!isObject(node) || node[key] === undefined) return false;
    node = node[key];
  }
  return true;
}

/**
 * Whether the package publishes a minimal example, read as its docs page
 * reads it: an `examples/minimal.ts` anywhere under `<root>/src`.
 */
async function publishesMinimal(root: string): Promise<boolean> {
  const { readdir } = await import('node:fs/promises');
  const { join } = await import('node:path');

  async function find(dir: string, at: string): Promise<boolean> {
    for (const entry of await readdir(dir, { withFileTypes: true })) {
      const path = `${at}/${entry.name}`;
      if (entry.isDirectory()) {
        if (
          entry.name !== 'node_modules' &&
          (await find(join(dir, entry.name), path))
        )
          return true;
      } else if (path.endsWith(`/${MINIMAL_EXAMPLE_FILE}`)) return true;
    }
    return false;
  }

  return find(join(root, 'src'), 'src');
}

/**
 * Item 12: the package's minimal example, composed as the docs render it
 * (its own mapping, never an example's; its gate granted), delivers a public
 * success example through the step, with only the kit's boundary mocked. A
 * package without one states why in `withoutMinimal`, and the file decides
 * which of the two is true.
 */
async function minimalProblem(
  step: DestinationStep,
  ctx: Context,
): Promise<Problem> {
  const { options } = ctx;
  const { withoutMinimal } = options;
  const given =
    options.minimal !== undefined || options.exportExamples !== undefined;
  if (withoutMinimal !== undefined && given)
    return 'the test passes both a minimal example and withoutMinimal: keep one';
  if (withoutMinimal !== undefined && !withoutMinimal.trim())
    return 'withoutMinimal needs the reason the package has no minimal example';
  if (withoutMinimal === undefined && !given)
    return `no minimal example: pass minimal (examples.minimal, published from src/${MINIMAL_EXAMPLE_FILE}), or withoutMinimal with the reason the package has none`;
  const published = await publishesMinimal(options.root);
  if (withoutMinimal !== undefined)
    return published
      ? `the package publishes ${MINIMAL_EXAMPLE_FILE}, so its docs render a quickstart this test never runs: pass minimal instead of withoutMinimal`
      : undefined;
  if (!published)
    return `the minimal example is not published: put it in src/${MINIMAL_EXAMPLE_FILE} (per export: src/<export>/${MINIMAL_EXAMPLE_FILE}) and re-export it as examples.minimal`;

  const { readFile } = await import('node:fs/promises');
  const { join } = await import('node:path');
  const meta = packageMetaOf(
    JSON.parse(await readFile(join(options.root, 'package.json'), 'utf8')),
  );
  const declared = Object.keys(meta.exports ?? {});
  let { minimal } = options;
  let exportName: string | undefined;
  if (declared.length > 1) {
    exportName = options.exportName;
    if (!exportName || !declared.includes(exportName))
      return `the package declares the exports ${declared.join(', ')}: pass exportName, the one this step is, and exportExamples`;
    const missing = declared.filter(
      (name) => !options.exportExamples?.[name]?.minimal,
    );
    if (missing.length)
      return missing
        .map((name) => `export ${name} has no minimal example`)
        .join(', ');
    minimal = options.exportExamples?.[exportName]?.minimal;
  }
  if (!minimal) return 'no minimal example (examples.minimal)';

  let quickstart: Flow.Quickstart['run'];
  try {
    quickstart = composeQuickstart(meta, minimal, exportName).run;
  } catch (error) {
    return `the quickstart does not compose: ${textOf(error)}`;
  }
  const { settings, config } = quickstart;

  const { keys, alternatives } = ctx.requires;
  const missing = keys.filter((key) => !hasPath(settings, key));
  if (missing.length)
    return `the minimal example lacks the required ${missing.join(', ')}`;
  for (const branches of alternatives)
    if (!branches.some((branch) => branch.every((p) => hasPath(settings, p))))
      return `the minimal example sets no alternative of ${branches
        .map((branch) => branch.join(' and '))
        .join(' or ')}`;
  // As published: the minimal example's own mapping is the only rule.
  const targets = ctx.events
    .filter(({ example }) => example.public !== false && sends(example))
    .map((target) => ({
      ...target,
      example: { ...target.example, mapping: undefined },
    }));
  if (!targets.length) return 'no public success example to deliver';

  // The gate granted as a user's consent would: a web page's walker consent,
  // a server event's own consent (a server collector serves many users).
  const gate = Object.keys(config?.consent ?? {});
  const grant = gate.length
    ? Object.fromEntries(gate.map((key) => [key, true]))
    : undefined;
  const server = meta.platform?.includes('server') ?? false;
  const run = (
    target: EventExample,
    runSettings: Record<string, unknown>,
    initError?: (error: unknown) => void,
  ) =>
    runDestination(
      step,
      ctx,
      target,
      { settings: runSettings, ...(config ? { config } : {}), initError },
      server && grant
        ? { ...target.event, consent: { ...target.event.consent, ...grant } }
        : target.event,
      server ? KIT_INGEST : undefined,
      server ? undefined : grant,
    );
  const notDelivered = (target: EventExample, delivery: DestinationRun) => {
    const failed = delivery.result.failed?.[STEP_ID];
    if (failed)
      return `the minimal example fails ${failed.reason?.code ?? 'its push'}: ${failed.reason?.message ?? textOf(failed.error)}`;
    if (!delivery.result.done?.[STEP_ID])
      return `the minimal example does not deliver example ${target.name}: the step is not done`;
    if (!delivery.effects.length)
      return `the minimal example sends nothing for example ${target.name}: the boundary received no call`;
    return undefined;
  };

  // R1: the first public example the minimal example delivers.
  let delivered: EventExample | undefined;
  let first: Problem;
  for (const target of targets) {
    const problem = notDelivered(target, await run(target, settings));
    if (!problem) {
      delivered = target;
      break;
    }
    first ??= problem;
  }
  if (!delivered) return first;

  // R2: a key the schema leaves optional is still required where init
  // refuses the minimal example's config without it (loadScript needs a site
  // id), or where the minimal example delivers nothing without it.
  const required = new Set([
    ...keys,
    ...alternatives.flat(2).map((path) => path.split('.')[0]),
  ]);
  const extra: string[] = [];
  for (const key of Object.keys(settings)) {
    if (required.has(key)) continue;
    const thrown: unknown[] = [];
    const without = await run(
      delivered,
      Object.fromEntries(
        Object.entries(settings).filter(([other]) => other !== key),
      ),
      (error) => thrown.push(error),
    );
    if (
      stepError(thrown[0])?.code !== 'config' &&
      !notDelivered(delivered, without)
    )
      extra.push(key);
  }
  if (extra.length)
    return `the minimal example sets ${extra.join(', ')}, which neither the schema nor its config requires`;

  // A vendor global's script loads on the page: a minimal example that
  // inserts none where loadScript inserts one leaves its calls queued.
  if (
    ctx.profile === 'vendor-global' &&
    !(await vendorScripts(
      step,
      ctx,
      delivered,
      settings,
      config ?? {},
      grant,
    )) &&
    (await vendorScripts(
      step,
      ctx,
      delivered,
      settings,
      { ...config, loadScript: true },
      grant,
    ))
  )
    return 'the minimal example loads no vendor script: the step loads it only with config.loadScript';
  return undefined;
}

/**
 * The marked vendor scripts one run inserts on the page with this config,
 * in a session opened as item 2 opens it (the page's document in the env).
 */
async function vendorScripts(
  step: DestinationStep,
  ctx: Context,
  target: EventExample,
  settings: Record<string, unknown>,
  config: Record<string, unknown>,
  grant?: WalkerOS.Consent,
): Promise<number> {
  const mapping = mappingOf(target.example, { event: target.event });
  const session = await openDestination(step, {
    settings,
    env: ctx.env,
    page: ctx.options.page,
    pageGlobals: true,
    config: {
      timeout: RUN_TIMEOUT,
      ...(mapping ? { mapping } : {}),
      ...config,
    },
  });
  try {
    if (grant) await session.run({ command: 'consent', data: grant });
    await session.run({ event: target.event });
    return session.scripts().marked;
  } finally {
    await session.close();
  }
}

/** Item 2 without an injectable boundary: the declared failure examples. */
async function declaredFailures(
  step: DestinationStep,
  ctx: Context,
): Promise<Problem> {
  const failures = Object.entries(ctx.options.examples).filter(
    ([, example]) => example.outcome?.status === 'failed',
  );
  if (!failures.length)
    return 'no boundary to fail (pass env) and no failure example (outcome failed)';
  const problems: string[] = [];
  for (const [name, example] of failures)
    for (const problem of await checkDestinationExample(step, example, {
      settings: ctx.options.settings,
      env: ctx.options.env,
      page: ctx.options.page,
    }))
      problems.push(`example ${name}: ${problem}`);
  return problems.length ? problems : undefined;
}

/** Item 2 for vendor globals: an injected script that fires `error`. */
async function vendorFailureProblem(
  step: DestinationStep,
  ctx: Context,
  primary: EventExample,
): Promise<Problem> {
  const mapping = mappingOf(primary.example, { event: primary.event });
  const own = declared(primary.example, ctx.options.settings);
  const session = await openDestination(step, {
    settings: own.settings,
    env: ctx.env,
    page: ctx.options.page,
    // The page's document replaces an env one, so the script lands where
    // the kit fires its `error`.
    pageGlobals: true,
    config: {
      timeout: RUN_TIMEOUT,
      ...own.config,
      loadScript: true,
      ...(mapping ? { mapping } : {}),
    },
  });
  try {
    await session.run({ event: primary.event });
    if (!session.scripts().marked) return declaredFailures(step, ctx);

    session.boundary.page?.failScripts();
    const run = await session.run({ event: primary.event });
    const reason = run.result.failed?.[STEP_ID]?.reason;
    if (reason?.code !== 'vendor-not-loaded')
      return `a push after the vendor script failed is not reported vendor-not-loaded (${show(reason)})`;
    const dlq = session.collector.destinations[STEP_ID]?.dlq ?? [];
    if (!dlq.length) return 'the vendor-not-loaded event is not in the DLQ';
    const errors = causeLines(session.logs, reason.code);
    return errors === 1
      ? undefined
      : `vendor-not-loaded writes ${errors} ERROR lines for ${reason.code} instead of the collector's one`;
  } finally {
    await session.close();
  }
}

/** Item 9: one chunk of a batch fails, the others land, the counts add up. */
async function batchProblem(
  step: DestinationStep,
  ctx: Context,
): Promise<Problem> {
  const { primary } = ctx;
  if (!primary) return 'no success event example to batch';
  const mapping = mappingOf(primary.example, { event: primary.event });
  const own = declared(primary.example, ctx.options.settings);
  const session = await openDestination(step, {
    settings: own.settings,
    env: ctx.runEnv,
    page: ctx.options.page,
    config: {
      timeout: RUN_TIMEOUT,
      ...own.config,
      batch: { size: 1000, wait: 60_000 },
      ...(mapping ? { mapping } : {}),
    },
    answers: (index) => (index === 0 ? { status: 500 } : {}),
    envAnswers: (index) =>
      index === 0
        ? { kind: 'reject', error: new Error('Connection refused') }
        : { kind: 'pass' },
  });
  try {
    const events = [1, 2, 3].map((n) => ({
      ...primary.event,
      id: `${primary.event.id ?? 'event'}-${n}`,
    }));
    for (const event of events) await session.run({ event });
    await session.collector.command('flush');

    const status = session.collector.status.destinations[STEP_ID];
    const dlq = session.collector.destinations[STEP_ID]?.dlq ?? [];
    const requests =
      session.boundary.requests.length +
      (session.envBoundary?.calls.length ?? 0);
    if (!requests) return 'the batch sent nothing';
    if (!status?.failed) return 'a failed chunk is not reported (failed 0)';
    if (dlq.length !== status.failed)
      return `the DLQ holds ${dlq.length} events for ${status.failed} failed`;
    if (requests > 1 && !status.count)
      return 'one chunk failed and no other chunk landed';
    return undefined;
  } finally {
    await session.close();
  }
}

/** Item 10: an event without user, data, globals and context. */
async function strippedProblem(
  ctx: Context,
  run: (
    target: EventExample,
    event: WalkerOS.DeepPartialEvent,
  ) => Promise<{ step: Step; delivered: boolean }>,
  confirm: (example: Flow.StepExample) => Promise<string[]>,
): Promise<Problem> {
  // An example whose own out is [] sends nothing by design (silent, ignore).
  const sending = ctx.events.filter(({ example }) => sends(example));
  if (!sending.length) return 'no success event example that sends';
  const problems: string[] = [];
  for (const target of sending) {
    const { user, data, globals, context, ...stripped } = target.event;
    const { step, delivered } = await run(target, stripped);
    if (failedCode(step) === 'missing-input') {
      if (!declaredFor(ctx, target, stripped, 'missing-input'))
        problems.push(
          `example ${target.name} fails missing-input without an out: [] example for that shape with a description`,
        );
      continue;
    }
    if (!delivered) continue;
    // Recipe R-d's other answer: a declared skip for that shape, confirmed.
    const skip = declaredFor(ctx, target, stripped, 'skip');
    if (!skip) {
      problems.push(
        `example ${target.name} without user, data, globals and context counts as delivered but nothing was sent (declare missing-input, or a skip: public: false, the same rule, out: [], a description)`,
      );
      continue;
    }
    for (const problem of await confirm(skip.example))
      problems.push(`declared skip ${skip.name}: ${problem}`);
  }
  return problems.length ? problems : undefined;
}

const SHAPE_KEYS = ['user', 'data', 'globals', 'context'];

/**
 * The example a package declares for a stripped event's shape (an event `in`
 * of that name without user, data, globals and context, `out: []`, a
 * description): with `outcome.code: 'missing-input'` (a reported failure),
 * or as a declared skip (`public: false`, no outcome, the target's rule).
 */
function declaredFor(
  ctx: Context,
  target: EventExample,
  stripped: WalkerOS.DeepPartialEvent,
  as: 'missing-input' | 'skip',
): { name: string; example: Flow.StepExample } | undefined {
  const found = Object.entries(ctx.options.examples).find(
    ([, example]) =>
      isEvent(example.in) &&
      example.in.name === stripped.name &&
      Array.isArray(example.out) &&
      example.out.length === 0 &&
      Boolean(example.description) &&
      SHAPE_KEYS.every((key) => {
        const value = isObject(example.in) ? example.in[key] : undefined;
        return (
          value === undefined || (isObject(value) && !Object.keys(value).length)
        );
      }) &&
      (as === 'missing-input'
        ? example.outcome?.code === 'missing-input'
        : example.public === false &&
          !example.outcome &&
          isEqual(example.mapping, target.example.mapping)),
  );
  return found && { name: found[0], example: found[1] };
}

/* ------------------------------------------------------------------------ */
/* Transformers                                                              */
/* ------------------------------------------------------------------------ */

type TransformerStep = Transformer.Init<Transformer.TypesGeneric>;

interface TransformerRun extends Step {
  initCalls: number;
  /** What made the flow fail to start (a throwing transformer factory). */
  startError?: unknown;
}

async function runTransformer(
  step: TransformerStep,
  ctx: Context,
  setup: Setup,
  event: WalkerOS.DeepPartialEvent,
  ingest?: Record<string, unknown>,
): Promise<TransformerRun> {
  let session: Session;
  try {
    session = await openTransformer(step, {
      env: ctx.runEnv,
      ...setup,
      config: { ...setup.config },
    });
  } catch (startError) {
    return {
      result: { ok: false },
      effects: [],
      logs: [],
      pending: 0,
      initCalls: 0,
      startError,
    };
  }
  try {
    const run = await session.run({ event, ingest });
    return { ...run, initCalls: session.initCalls() };
  } finally {
    await session.close();
  }
}

/** A flow that did not start, as a problem; a StepError counts as reported. */
function startProblem(run: TransformerRun): Problem {
  if (run.startError === undefined) return undefined;
  return `the flow does not start: ${textOf(run.startError)}`;
}

async function transformerItem(
  item: number,
  step: TransformerStep,
  ctx: Context,
): Promise<Problem> {
  const { options, primary } = ctx;
  const base = (target?: EventExample) =>
    declared(target?.example, options.settings);
  const event = primary?.event ?? getEvent('page view');

  switch (item) {
    case 1: {
      if (!pureJson(options.settings)) return 'settings are not pure JSON';
      const problems: string[] = [];
      for (const target of ctx.events) {
        const run = await runTransformer(
          step,
          ctx,
          { ...base(target), env: undefined },
          target.event,
        );
        const started = startProblem(run);
        if (started) problems.push(`example ${target.name}: ${started}`);
        const code = failedCode(run);
        if (code && NOT_STARTED.includes(code))
          problems.push(`example ${target.name} fails ${code} without env`);
      }
      return problems.length ? problems.join(', ') : undefined;
    }

    case 2: {
      const problems: string[] = [];
      if (requiresSomething(ctx.requires)) {
        const run = await runTransformer(
          step,
          ctx,
          { ...base(primary), settings: {} },
          event,
        );
        // Refusing to start with a StepError is reported too, at the start.
        if (run.startError !== undefined) {
          if (!stepError(run.startError))
            problems.push(
              'a transformer that cannot work throws a plain error at the start: throw a StepError',
            );
        } else if (run.result.ok || !run.result.reason)
          problems.push(
            'a transformer that cannot work does not answer ok: false with a reason',
          );
        if (run.effects.length)
          problems.push('an event passes a transformer that cannot work');
      }
      const failures = Object.fromEntries(
        Object.entries(options.examples).filter(
          ([, example]) => example.outcome?.status === 'failed',
        ),
      );
      if (Object.keys(failures).length)
        await runExamples('transformer', step, failures, {
          settings: options.settings,
          env: options.env,
        }).catch((error: unknown) => problems.push(textOf(error)));
      return problems.length ? problems.join(', ') : undefined;
    }

    case 4: {
      const thrown: unknown[] = [];
      await runTransformer(
        step,
        ctx,
        {
          ...base(primary),
          settings: {},
          initError: (error) => thrown.push(error),
        },
        event,
      );
      return notReadyProblem(ctx, thrown);
    }

    case 5: {
      const run = await runTransformer(step, ctx, base(primary), event);
      return (
        startProblem(run) ??
        (run.initCalls
          ? `init makes ${run.initCalls} request(s) or SDK call(s); init stays offline`
          : undefined)
      );
    }

    case 6: {
      const reads = new Set<string>();
      for (const target of ctx.events)
        await runTransformer(
          step,
          ctx,
          { ...base(target), reads },
          target.event,
        );
      return settingsProblem(ctx, reads);
    }

    case 7: {
      const run = await runTransformer(
        step,
        ctx,
        base(primary),
        withCanary(event),
        {
          kitCanary: CANARY,
        },
      );
      const found = leaks(run.logs, run);
      if (textOf(run.startError).includes(CANARY))
        found.push('the start error message');
      return (
        startProblem(run) ??
        (found.length
          ? `personal data reaches ${[...new Set(found)].join(', ')}`
          : undefined)
      );
    }

    case 10:
      if (!ctx.events.length) return ingestInputProblem(step, ctx);
      return strippedProblem(
        ctx,
        async (target, stripped) => {
          const run = await runTransformer(step, ctx, base(target), stripped);
          return {
            step: run,
            delivered: run.result.ok && !run.effects.length,
          };
        },
        (example) =>
          runExamples(
            'transformer',
            step,
            { skip: example },
            {
              settings: options.settings,
              env: options.env,
            },
          ).then(
            () => [],
            (error: unknown) => [textOf(error)],
          ),
      );
  }
  return undefined;
}

/**
 * Item 10 for a transformer whose input is the ingest (no success example
 * carries an event `in`, e.g. a request to decode): an event without that
 * ingest must be reported. Its declared `missing-input` example (an event
 * `in`, `out: []`, a description) runs and must hold.
 */
async function ingestInputProblem(
  step: TransformerStep,
  ctx: Context,
): Promise<Problem> {
  const declared = Object.entries(ctx.options.examples).filter(
    ([, example]) =>
      isEvent(example.in) &&
      example.outcome?.status === 'failed' &&
      example.outcome.code === 'missing-input' &&
      Array.isArray(example.out) &&
      example.out.length === 0 &&
      Boolean(example.description),
  );
  if (!declared.length)
    return 'no example carries an event, and no missing-input example (an event without the ingest, out: [], a description) shows it is reported';
  return runExamples('transformer', step, Object.fromEntries(declared), {
    settings: ctx.options.settings,
    env: ctx.options.env,
  }).then(
    () => undefined,
    (error: unknown) => textOf(error),
  );
}

/* ------------------------------------------------------------------------ */
/* Stores                                                                    */
/* ------------------------------------------------------------------------ */

type StoreStep = Store.Init<Store.TypesGeneric>;

/** Store operations run in one session, with the setup their examples declare. */
interface StoreGroup {
  setup: Setup;
  operations: StoreOperation[];
}

/**
 * The success examples' operations by the setup they declare (`declared`):
 * those without their own settings or config share the run's session, one
 * with its own gets a session of its own.
 */
function storeGroups(ctx: Context): StoreGroup[] {
  const { examples, settings } = ctx.options;
  const shared: StoreGroup = {
    setup: { ...declared(undefined, settings), env: ctx.env },
    operations: [],
  };
  const groups = [shared];
  for (const example of Object.values(examples)) {
    if (example.outcome || !isStoreOperation(example.in)) continue;
    if (example.settings === undefined && example.config === undefined)
      shared.operations.push(example.in);
    else
      groups.push({
        setup: { ...declared(example, settings), env: ctx.env },
        operations: [example.in],
      });
  }
  return groups.filter(({ operations }) => operations.length);
}

async function withStore<R>(
  step: StoreStep,
  setup: Setup,
  fn: (session: Session) => Promise<R>,
): Promise<R> {
  const session = await openStore(step, setup);
  try {
    return await fn(session);
  } finally {
    await session.close();
  }
}

/**
 * Which operation examples reach the SDK boundary in a normal run (at least
 * one call on the examples env), from the session's own call record. Items 2
 * and 3 judge those only; an operation that no example reaches fails them,
 * so a store cannot pass by never calling its client.
 */
async function reachingOperations(
  step: StoreStep,
  groups: StoreGroup[],
): Promise<{ reaching: StoreGroup[]; problems: string[] }> {
  const reaching: StoreGroup[] = [];
  for (const { setup, operations } of groups) {
    const reached = await withStore(step, setup, async (session) => {
      const flags: boolean[] = [];
      for (const operation of operations) {
        const before = session.envBoundary?.calls.length ?? 0;
        await runStoreOperation(session, operation).catch(() => undefined);
        flags.push((session.envBoundary?.calls.length ?? 0) > before);
      }
      return flags;
    });
    const operationsReaching = operations.filter((_, index) => reached[index]);
    if (operationsReaching.length)
      reaching.push({ setup, operations: operationsReaching });
  }
  const all = groups.flatMap(({ operations }) => operations);
  const reached = reaching.flatMap(({ operations }) => operations);
  const kinds = [...new Set(all.map(({ operation }) => operation))];
  const problems = kinds
    .filter((kind) => !reached.some(({ operation }) => operation === kind))
    .map((kind) => `no example of ${kind} reaches the SDK`);
  return { reaching, problems };
}

async function storeItem(
  item: number,
  step: StoreStep,
  ctx: Context,
): Promise<Problem> {
  const { options } = ctx;
  const groups = storeGroups(ctx);
  // Items 1, 4 and 5 start the store with no example to run.
  const base: Setup = { settings: options.settings, env: ctx.env };

  switch (item) {
    case 1: {
      if (!pureJson(options.settings)) return 'settings are not pure JSON';
      const thrown: unknown[] = [];
      await withStore(
        step,
        { settings: options.settings, initError: (e) => thrown.push(e) },
        async () => undefined,
      ).catch((error: unknown) => thrown.push(error));
      return thrown.length
        ? `does not start without env: ${textOf(thrown[0])}`
        : undefined;
    }

    case 2: {
      if (!ctx.env) return storeDeclaredFailures(step, ctx);
      if (!groups.length) return 'no store operation example to fail';
      const { reaching, problems } = await reachingOperations(step, groups);
      for (const { label, answer } of failureEnvAnswers) {
        // A store call has no collector timeout around it here: a call that
        // never settles is item 3's late answer, not a failure to wait for.
        if (answer.kind === 'hang') continue;
        for (const { setup, operations } of reaching)
          await withStore(
            step,
            { ...setup, envAnswers: () => answer },
            async (session) => {
              for (const operation of operations) {
                const logsBefore = session.logs.length;
                const error = await runStoreOperation(session, operation).then(
                  () => undefined,
                  (thrown: unknown) => thrown,
                );
                if (!stepError(error))
                  problems.push(
                    `${label} on ${operation.operation} ${error ? 'throws a plain error' : 'is not reported'}: throw a StepError`,
                  );
                if (errorsIn(session.logs.slice(logsBefore)))
                  problems.push(
                    `${label} on ${operation.operation} is logged by the store; the collector writes the one line`,
                  );
              }
            },
          );
      }
      return problems.length ? [...new Set(problems)].join(', ') : undefined;
    }

    case 3: {
      if (!ctx.env) return 'no SDK boundary to answer late (pass env)';
      const { reaching, problems } = await reachingOperations(step, groups);
      for (const { setup, operations } of reaching)
        await withStore(
          step,
          { ...setup, envAnswers: () => ({ kind: 'late' }) },
          async (session) => {
            for (const operation of operations) {
              await runStoreOperation(session, operation).catch(
                () => undefined,
              );
              if (session.envBoundary?.pending())
                problems.push(
                  `${operation.operation} settles before its SDK call did (a floating call)`,
                );
            }
          },
        );
      return problems.length ? problems.join(', ') : undefined;
    }

    case 4: {
      const thrown: unknown[] = [];
      await withStore(
        step,
        { settings: {}, env: ctx.env, initError: (e) => thrown.push(e) },
        async () => undefined,
      ).catch(() => undefined);
      return notReadyProblem(ctx, thrown);
    }

    case 5: {
      const calls = await withStore(step, base, async (session) =>
        session.initCalls(),
      );
      return calls
        ? `init makes ${calls} request(s) or SDK call(s); init stays offline`
        : undefined;
    }

    case 6: {
      const reads = new Set<string>();
      for (const { setup, operations } of groups)
        await withStore(step, { ...setup, reads }, async (session) => {
          for (const operation of operations)
            await runStoreOperation(session, operation).catch(() => undefined);
        });
      return settingsProblem(ctx, reads);
    }

    case 7: {
      const found: string[] = [];
      for (const envAnswer of [
        { kind: 'pass' } satisfies EnvAnswer,
        {
          kind: 'reject',
          error: new Error(`Request failed: ${CANARY}`),
        } satisfies EnvAnswer,
      ])
        for (const { setup, operations } of groups)
          await withStore(
            step,
            { ...setup, envAnswers: () => envAnswer },
            async (session) => {
              for (const operation of operations) {
                const planted =
                  operation.operation === 'set'
                    ? { ...operation, value: CANARY }
                    : operation;
                const error = await runStoreOperation(session, planted).then(
                  () => undefined,
                  (thrown: unknown) => thrown,
                );
                if (textOf(error).includes(CANARY))
                  found.push('the thrown error message');
              }
              found.push(...leaks(session.logs));
            },
          );
      return found.length
        ? `personal data reaches ${[...new Set(found)].join(', ')}`
        : undefined;
    }
  }
  return undefined;
}

async function storeDeclaredFailures(
  step: StoreStep,
  ctx: Context,
): Promise<Problem> {
  const failures = Object.fromEntries(
    Object.entries(ctx.options.examples).filter(
      ([, example]) => example.outcome?.status === 'failed',
    ),
  );
  if (!Object.keys(failures).length)
    return 'no SDK boundary to fail (pass env) and no failure example (outcome failed)';
  return runExamples('store', step, failures, {
    settings: ctx.options.settings,
  }).then(
    () => undefined,
    (error: unknown) => textOf(error),
  );
}

/* ------------------------------------------------------------------------ */
/* Sources                                                                   */
/* ------------------------------------------------------------------------ */

type SourceStep = Source.Init<Source.TypesGeneric>;

/** Add the canary to every plain object of an input (item 7 for sources). */
function plantCanary(value: unknown, depth = 0): unknown {
  if (depth > 5) return value;
  if (Array.isArray(value))
    return value.map((item) => plantCanary(item, depth + 1));
  if (!isObject(value)) return value;
  const planted: Record<string, unknown> = { kitCanary: CANARY };
  for (const [key, inner] of Object.entries(value))
    planted[key] = plantCanary(inner, depth + 1);
  return planted;
}

function hasCanary(value: unknown): boolean {
  return textOf(value).includes(CANARY);
}

async function sourceItem(
  item: number,
  step: SourceStep,
  ctx: Context,
): Promise<Problem> {
  const { options } = ctx;

  const start = async (setup: Setup) => {
    const thrown: unknown[] = [];
    const session = await openSource(step, {
      page: options.page,
      ...setup,
      initError: (error) => thrown.push(error),
    }).catch((error: unknown) => {
      thrown.push(error);
      return undefined;
    });
    const initCalls = session?.initCalls() ?? 0;
    const logs = session?.logs ?? [];
    await session?.close();
    return { thrown, initCalls, logs };
  };

  switch (item) {
    case 1: {
      if (!pureJson(options.settings)) return 'settings are not pure JSON';
      const { thrown, logs } = await start({ settings: options.settings });
      if (thrown.length)
        return `does not start without env: ${textOf(thrown[0])}`;
      return errorsIn(logs) ? 'logs an ERROR when it starts' : undefined;
    }

    case 4: {
      const { thrown } = await start({ settings: {}, env: ctx.env });
      return notReadyProblem(ctx, thrown);
    }

    case 5: {
      const { initCalls } = await start({
        settings: options.settings,
        env: ctx.env,
      });
      return initCalls
        ? `init makes ${initCalls} request(s) or SDK call(s); init stays offline`
        : undefined;
    }

    case 6: {
      const reads = new Set<string>();
      await start({ settings: options.settings, env: ctx.env, reads });
      return settingsProblem(ctx, reads);
    }

    case 7: {
      const { createTrigger } = options;
      if (!createTrigger)
        return 'sources run their examples through the package createTrigger: pass it';
      const found: string[] = [];
      let planted = 0;
      for (const example of Object.values(options.examples)) {
        const input = plantCanary(example.in);
        if (!hasCanary(input)) continue;
        planted++;
        const logs: LogLine[] = [];
        const own = declared(example, options.settings);
        await onPage(options.page, async () => {
          const instance = await createTrigger(
            sourceConfig(
              step,
              { env: options.env, config: own.config },
              [],
              logs,
              own.settings,
            ),
          );
          try {
            await instance
              .trigger(
                example.trigger?.type,
                example.trigger?.options,
              )(input)
              .then(
                (result) => {
                  if (hasCanary(isObject(result) ? result.error : undefined))
                    found.push('the answered error');
                },
                (error: unknown) => {
                  if (hasCanary(error)) found.push('the thrown error message');
                },
              );
          } finally {
            await instance.flow?.collector.command('shutdown');
          }
        });
        found.push(...leaks(logs));
      }
      if (!planted)
        return 'no example input carries an object to plant the canary in';
      return found.length
        ? `personal data reaches ${[...new Set(found)].join(', ')}`
        : undefined;
    }
  }
  return undefined;
}

/* ------------------------------------------------------------------------ */
/* Entry                                                                     */
/* ------------------------------------------------------------------------ */

type KitArgs =
  | ['destination', DestinationStep]
  | ['transformer', TransformerStep]
  | ['store', StoreStep]
  | ['source', SourceStep];

/**
 * Profiles of steps that run in a browser: they run on the step's page, so
 * a server package on `web-sdk` cannot skip item 5 by mistake, and items 2,
 * 6 and 8 never run without the page's scripts.
 */
const BROWSER_PROFILES: Profile[] = ['web-sdk', 'vendor-global'];

const KIND_PROFILES: Record<KitArgs[0], Profile[]> = {
  destination: ['http', 'sdk-env', 'web-sdk', 'vendor-global', 'socket'],
  transformer: ['transformer'],
  store: ['socket'],
  source: ['source'],
};

type ConformanceArgs =
  | ['destination', DestinationStep, ConformanceOptions]
  | ['transformer', TransformerStep, ConformanceOptions]
  | ['source', SourceStep, ConformanceOptions]
  | ['store', StoreStep, ConformanceOptions];

function kitArgs(args: ConformanceArgs): KitArgs {
  switch (args[0]) {
    case 'destination':
      return ['destination', args[1]];
    case 'transformer':
      return ['transformer', args[1]];
    case 'store':
      return ['store', args[1]];
    case 'source':
      return ['source', args[1]];
  }
}

/**
 * Check a step against the contract. Resolves when every check its profile
 * runs passes; otherwise rejects with one `ConformanceError` listing every
 * failed item. Runs on real timers.
 */
export function conformance<T extends Destination.TypesGeneric>(
  kind: 'destination',
  step: Destination.Instance<T>,
  options: ConformanceOptions,
): Promise<void>;
export function conformance<T extends Transformer.TypesGeneric>(
  kind: 'transformer',
  step: Transformer.Init<T>,
  options: ConformanceOptions,
): Promise<void>;
export function conformance<T extends Source.TypesGeneric>(
  kind: 'source',
  step: Source.Init<T>,
  options: ConformanceOptions,
): Promise<void>;
export function conformance<T extends Store.TypesGeneric>(
  kind: 'store',
  step: Store.Init<T>,
  options: ConformanceOptions,
): Promise<void>;
export async function conformance(...given: ConformanceArgs): Promise<void> {
  const [kind, , options] = given;
  if (timersAreFake())
    throw new Error(
      'conformance runs on real timers: call jest.useRealTimers() first',
    );
  if (!KIND_PROFILES[kind].includes(options.profile))
    throw new Error(
      `profile ${options.profile} is not a ${kind} profile (${KIND_PROFILES[kind].join(', ')})`,
    );
  if (BROWSER_PROFILES.includes(options.profile) && !options.page)
    throw new Error(
      `profile ${options.profile} runs on a page: pass page from @walkeros/web-core/dev`,
    );

  const args = kitArgs(given);
  const ctx = contextOf(options);
  const items = PROFILE_ITEMS[options.profile].filter(
    (item) =>
      item !== 9 || (args[0] === 'destination' && Boolean(args[1].pushBatch)),
  );
  if (args[0] === 'destination') items.push(11, 12);
  items.push(13);

  const pending = options.pending ?? [];
  const seen = new Set<(typeof pending)[number]>();
  const found = new Map<number, string[]>();
  for (const item of items) {
    const problem = await check(args, item, ctx).catch(
      (error: unknown) => `the check threw: ${textOf(error)}`,
    );
    const unlisted = [problem ?? []].flat().filter((text) => {
      const example = exampleOf(text, Object.keys(options.examples));
      const entry = pending.find(
        (known) => known.item === item && known.example === example,
      );
      if (entry) seen.add(entry);
      return !entry;
    });
    if (unlisted.length) found.set(item, unlisted);
  }
  for (const entry of pending)
    if (!seen.has(entry))
      found.set(entry.item, [
        ...(found.get(entry.item) ?? []),
        `pending entry { item: ${entry.item}, example: '${entry.example}' } no longer fails: remove it`,
      ]);
  const failures = [...found]
    .sort(([a], [b]) => a - b)
    .map(([item, list]): [number, string] => [item, list.join(', ')]);
  if (failures.length) throw new ConformanceError(failures);
}

/** The example a problem opens with (`example <name>`), else `'*'`. */
function exampleOf(problem: string, names: string[]): string {
  const named = names.filter(
    (name) =>
      problem.startsWith(`example ${name}:`) ||
      problem.startsWith(`example ${name} `),
  );
  // The longest name wins where one name starts another (page, page view).
  return named.sort((a, b) => b.length - a.length)[0] ?? '*';
}

/**
 * The run of every example as published, the same for every kind: what the
 * kind's own checks run it with.
 */
function publishedArgs(args: KitArgs, ctx: Context): RunArgs {
  const { examples, settings, env, page, createTrigger } = ctx.options;
  switch (args[0]) {
    // The examples env as the test passes it: outs written against it are
    // recorded on its simulation paths, under every profile.
    case 'destination':
      return ['destination', args[1], examples, { settings, env, page }];
    case 'transformer':
      return ['transformer', args[1], examples, { settings, env }];
    case 'store':
      return ['store', args[1], examples, { settings, env }];
    case 'source':
      return [
        'source',
        args[1],
        examples,
        { settings, env, page, createTrigger },
      ];
  }
}

/**
 * Item 1 of every kind also runs each example as `walkerOS.json` publishes
 * it: its published code must do what its source does. A destination's
 * examples must also hold: every out and outcome as declared.
 */
async function check(
  args: KitArgs,
  item: number,
  ctx: Context,
): Promise<Problem> {
  if (item === 13) return vendorFactsProblem(ctx.options.root);
  const problem = await kindCheck(args, item, ctx);
  if (item !== 1) return problem;
  const problems = await publishedProblems(
    publishedArgs(args, ctx),
    args[0] === 'destination',
  );
  if (problem) problems.unshift(...[problem].flat());
  return problems.length ? problems : undefined;
}

function kindCheck(
  args: KitArgs,
  item: number,
  ctx: Context,
): Promise<Problem> {
  switch (args[0]) {
    case 'destination':
      return destinationItem(item, args[1], ctx);
    case 'transformer':
      return transformerItem(item, args[1], ctx);
    case 'store':
      return storeItem(item, args[1], ctx);
    case 'source':
      return sourceItem(item, args[1], ctx);
  }
}
