/**
 * The step-example harness of the cli integration suites: collect a flow
 * file's examples, simulate each through its prebuilt flow bundle, compare
 * outs in a normalized form, and, with `RECORD=1`, write the actual outs back
 * into the file.
 */

import fs from 'fs';
import path from 'path';
import type { Flow, Logger, Simulation, WalkerOS } from '@walkeros/core';
import { isObject } from '@walkeros/core';
import { applyExample } from '@walkeros/core/dev';
import { buildDataPayload, bundleCore } from '../../commands/bundle/bundler.js';
import { loadBundleConfig } from '../../config/loader.js';
import { validateFlowConfig } from '../../config/validators.js';
import {
  simulateDestination,
  simulateSource,
  simulateTransformer,
} from '../../commands/push/index.js';
import { toPrintable } from '../../core/to-printable.js';

export type StepKind = 'source' | 'transformer' | 'destination';

export interface ExampleCase {
  stepKind: StepKind;
  stepName: string;
  exampleName: string;
  example: Flow.StepExample;
}

/** `<flow>.<kind>s.<step>.<example>`, e.g. `server.destinations.meta.purchase`. */
export type ExampleKey = string;

/** One flow of a file, bundled once, and the data payload baked into it. */
export interface PrebuiltBundle {
  flowName: string;
  path: string;
  data: Record<string, unknown>;
}

/**
 * The request and consent an example runs with: a step example has no field
 * for either, so the suite states them per example.
 */
export interface CaseContext {
  /** The request a transformer or destination reads via `ctx.ingest`. */
  ingest?: Record<string, unknown>;
  /** The collector's starting consent. */
  consent?: WalkerOS.Consent;
  /** A decoder transformer: the example's `in` is the request, not an event. */
  decoder?: boolean;
}

const KINDS: StepKind[] = ['source', 'transformer', 'destination'];

const section = (kind: StepKind) => `${kind}s` as const;

export function exampleKey(flowName: string, c: ExampleCase): ExampleKey {
  return `${flowName}.${section(c.stepKind)}.${c.stepName}.${c.exampleName}`;
}

export function collectExampleCases(
  config: Flow.Json,
  flowName: string,
): ExampleCase[] {
  const flow = config.flows[flowName];
  if (!flow) throw new Error(`no flow "${flowName}"`);
  return KINDS.flatMap((stepKind) =>
    Object.entries(flow[section(stepKind)] ?? {}).flatMap(([stepName, step]) =>
      Object.entries(step.examples ?? {}).map(([exampleName, example]) => ({
        stepKind,
        stepName,
        exampleName,
        example,
      })),
    ),
  );
}

/** Bundles one flow of `config` (skipWrapper) for every simulation of its examples. */
export async function bundleExampleFlow(
  config: Flow.Json,
  configPath: string,
  flowName: string,
  dir: string,
  logger: Logger.Instance,
): Promise<PrebuiltBundle> {
  const { flowSettings, buildOptions } = loadBundleConfig(config, {
    configPath,
    flowName,
  });
  const output = path.join(dir, flowName, `${flowName}.mjs`);
  buildOptions.output = output;
  buildOptions.skipWrapper = true;
  buildOptions.format = 'esm';
  buildOptions.cache = false;
  buildOptions.minify = false;
  await bundleCore(flowSettings, buildOptions, logger);
  // After bundleCore: it applies the collector defaults in place.
  return { flowName, path: output, data: buildDataPayload(flowSettings) };
}

/**
 * The outs on a pinned clock: a daily rotating fingerprint and a receive time
 * depend on the date.
 */
export const RECORDED_DAY = new Date('2026-09-24T12:00:00.000Z');

/** Fakes only Date, on RECORDED_DAY; timers stay real (bundling, HTTP, polling). */
export function pinClock(): void {
  jest.useFakeTimers({
    doNotFake: [
      'hrtime',
      'nextTick',
      'performance',
      'queueMicrotask',
      'requestAnimationFrame',
      'cancelAnimationFrame',
      'requestIdleCallback',
      'cancelIdleCallback',
      'setImmediate',
      'clearImmediate',
      'setInterval',
      'clearInterval',
      'setTimeout',
      'clearTimeout',
    ],
    now: RECORDED_DAY,
  });
}

/**
 * Outs record the walkerOS version they ran with, as the default
 * `source.release` and Piwik PRO's `ts_v`; a release build stamps its own
 * version, so both compare as one placeholder.
 */
const VERSION = '<walkerOS version>';
const TS_V = /(\bts_v=)[^&"]+/g;

/**
 * The per-run random `trace` is dropped and the walkerOS version replaced,
 * also inside JSON strings; `parse` keeps those strings parsed.
 */
function scrub(value: unknown, parse: boolean): unknown {
  if (typeof value === 'string') {
    if (!/^[[{]/.test(value)) return value.replace(TS_V, `$1${VERSION}`);
    let parsed: unknown;
    try {
      parsed = JSON.parse(value);
    } catch {
      return value;
    }
    const inner = scrub(parsed, parse);
    return parse ? inner : JSON.stringify(inner);
  }
  if (Array.isArray(value)) return value.map((item) => scrub(item, parse));
  if (isObject(value)) {
    const result: Record<string, unknown> = {};
    for (const [key, item] of Object.entries(value)) {
      if (key === 'trace') continue;
      result[key] =
        key === 'release' && isObject(item)
          ? Object.fromEntries(Object.keys(item).map((k) => [k, VERSION]))
          : scrub(item, parse);
    }
    return result;
  }
  return value;
}

/** Comparable form of an out: JSON strings inside effects are parsed. */
export function normalize(value: unknown): unknown {
  return scrub(value, true);
}

export function toEvent(value: unknown): Record<string, unknown> {
  if (!isObject(value)) throw new Error('example in is not an event');
  return value;
}

function isConsent(value: unknown): value is WalkerOS.Consent {
  return (
    isObject(value) &&
    Object.values(value).every((granted) => typeof granted === 'boolean')
  );
}

/**
 * The effects a source simulation produced for one example: its own walker
 * commands (recorded as `elb` calls), then the events it emitted.
 */
function sourceOut(result: Simulation.Result, c: ExampleCase): Flow.StepOut {
  const commands: Flow.StepOut = result.calls
    .filter((call) => call.fn === 'elb')
    .map((call) => ['elb', ...call.args]);
  // Only the simulated source runs. Of its events keep the ones its trigger
  // fired: a browser source's own load page view is not the example's.
  let events = result.events;
  const trigger = c.example.trigger?.type;
  if (trigger && events.some((event) => event.trigger === trigger))
    events = events.filter((event) => event.trigger === trigger);
  return [
    ...commands,
    ...events.map((event): Flow.StepOut[number] => {
      const { id, ...rest } = event;
      return ['elb', rest];
    }),
  ];
}

function transformerOut(result: Simulation.Result): Flow.StepOut {
  if (result.events.length === 0) return [['return', false]];
  return result.events.map((event) => ['return', { event }]);
}

/**
 * Recorded vendor calls, in the printable form `push --simulate --json`
 * shows (a Buffer becomes its UTF-8 text).
 */
function destinationOut(result: Simulation.Result): Flow.StepOut {
  return result.calls.map((call) => [
    call.fn,
    ...call.args.map((arg) => toPrintable(arg)),
  ]);
}

/**
 * The bundle's data payload with the example's own settings and config in its
 * step, or undefined when the example has none: a prebuilt bundle runs the
 * config baked into it unless `data` is passed.
 */
export function exampleData(
  bundle: PrebuiltBundle,
  c: ExampleCase,
): Record<string, unknown> | undefined {
  if (c.example.settings === undefined && c.example.config === undefined)
    return undefined;
  const steps = bundle.data[section(c.stepKind)];
  const step = isObject(steps) ? steps[c.stepName] : undefined;
  if (!isObject(steps) || !isObject(step) || !isObject(step.config))
    throw new Error(
      `${bundle.flowName}.${section(c.stepKind)}.${c.stepName} example "${c.exampleName}" has its own settings or config, and the step's config is not in the bundle's data payload (it holds a $code, $env, $secret or $store value), so a prebuilt bundle cannot run it`,
    );
  const run = applyExample(c.example, step.config.settings, step.config);
  return {
    ...bundle.data,
    [section(c.stepKind)]: {
      ...steps,
      [c.stepName]: {
        ...step,
        config:
          run.settings === undefined
            ? run.config
            : { ...run.config, settings: run.settings },
      },
    },
  };
}

/** Simulates one example through its flow and returns the out it produced. */
export async function simulateExampleCase(
  bundle: PrebuiltBundle,
  config: Flow.Json,
  c: ExampleCase,
  context: CaseContext = {},
): Promise<Flow.StepOut> {
  const base = {
    flow: bundle.flowName,
    bundlePath: bundle.path,
    silent: true,
    data: exampleData(bundle, c),
  };
  if (c.stepKind === 'source') {
    const result = await simulateSource(
      config,
      { content: c.example.in, trigger: c.example.trigger },
      { ...base, sourceId: c.stepName, consent: context.consent },
    );
    if (result.error) throw result.error;
    return sourceOut(result, c);
  }
  if (c.stepKind === 'transformer') {
    const result = await simulateTransformer(
      config,
      context.decoder ? {} : toEvent(c.example.in),
      {
        ...base,
        transformerId: c.stepName,
        ingest: context.decoder ? toEvent(c.example.in) : context.ingest,
        consent: context.consent,
      },
    );
    if (result.error) throw result.error;
    return transformerOut(result);
  }
  // A destination that requires consent starts from the event's own consent,
  // else from everything granted. Others start without, as their outs were
  // recorded: seeded consent reaches a Consent Mode destination as a gtag
  // consent update. A command example runs as its command.
  const input = toEvent(c.example.in);
  const stepConfig =
    config.flows[bundle.flowName]?.destinations?.[c.stepName]?.config;
  const run = isObject(stepConfig)
    ? applyExample(c.example, stepConfig.settings, stepConfig)
    : applyExample(c.example);
  const requires =
    Array.isArray(run.config.require) && run.config.require.length > 0;
  const result = await simulateDestination(config, input, {
    ...base,
    destinationId: c.stepName,
    ingest: context.ingest,
    command: c.example.command,
    consent:
      context.consent ??
      (!requires
        ? undefined
        : isConsent(input.consent)
          ? input.consent
          : { functional: true, marketing: true }),
  });
  if (result.error) throw result.error;
  return destinationOut(result);
}

export function isRecordMode(): boolean {
  return process.env.RECORD === '1';
}

export class RecordFlipError extends Error {
  name = 'RecordFlipError';
}

function isStepOut(value: unknown): value is Flow.StepOut {
  return (
    Array.isArray(value) &&
    value.every(
      (effect) => Array.isArray(effect) && typeof effect[0] === 'string',
    )
  );
}

/** No vendor call (`[]`), or a transformer dropping the event (`[["return", false]]`). */
function notSent(out: Flow.StepOut): boolean {
  return (
    out.length === 0 ||
    (out.length === 1 && out[0][0] === 'return' && out[0][1] === false)
  );
}

/**
 * Writes each result as its example's `out` in `file`, with the per-run trace
 * dropped and the walkerOS version as a placeholder. Whether an out is sent is
 * the example's claim, so an out that would change between not sent and sent
 * is refused and nothing is written.
 */
export function recordOuts(
  file: string,
  results: ReadonlyMap<ExampleKey, unknown>,
): void {
  const config = validateFlowConfig(JSON.parse(fs.readFileSync(file, 'utf8')));
  const unmatched = new Set(results.keys());
  const flips: string[] = [];
  const writes: [Flow.StepExample, Flow.StepOut][] = [];
  for (const flowName of Object.keys(config.flows)) {
    for (const c of collectExampleCases(config, flowName)) {
      const key = exampleKey(flowName, c);
      if (!results.has(key)) continue;
      unmatched.delete(key);
      const out = scrub(results.get(key), false);
      if (!isStepOut(out))
        throw new Error(`${file}: ${key} result is not a list of effects`);
      const before = c.example.out;
      if (before && notSent(before) !== notSent(out))
        flips.push(
          `${key}: ${JSON.stringify(before)} would become ${JSON.stringify(out)}`,
        );
      if (JSON.stringify(before) !== JSON.stringify(out))
        writes.push([c.example, out]);
    }
  }
  if (unmatched.size > 0)
    throw new Error(`${file}: no example ${[...unmatched].join(', ')}`);
  if (flips.length > 0)
    throw new RecordFlipError(
      `${file}: an out flips between not sent (no call, or the event dropped) and sent:\n${flips.join('\n')}`,
    );
  if (writes.length === 0) return;
  for (const [example, out] of writes) example.out = out;
  fs.writeFileSync(file, `${JSON.stringify(config, null, 2)}\n`);
}
