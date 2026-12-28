/* eslint-disable @typescript-eslint/no-explicit-any */
import type {
  Elb,
  On,
  Logger,
  Mapping as WalkerOSMapping,
  Collector,
  Context as BaseContext,
} from './index';
import type { Ingest } from './ingest';
import type { DestroyFn, SetupFn } from './lifecycle';
import type { RespondFn } from '../respond';
import type { Route } from './transformer';
import type { ConfigTypes, EntryTypes, TypedStepEntry } from './util';

/**
 * Base Env interface for dependency injection into sources.
 *
 * `env` is the author's dependency bag: platform and vendor dependencies are
 * injected here, making sources platform-agnostic. The five capabilities the
 * collector provides (`push`, `command`, `sources`, `elb`, `logger`) are
 * runtime-owned and applied last, so author values for them are ignored. To
 * mock the collector boundary in a test, call the factory directly with a
 * hand-built `Context`, or declare `InitSource.terminus`.
 */
export interface BaseEnv {
  [key: string]: unknown;
  push: Collector.PushFn;
  command: Collector.CommandFn;
  sources?: Collector.Sources;
  elb: Elb.Fn;
  logger: Logger.Instance;
}

/**
 * Type bundle for source generics.
 * Groups Settings, Mapping, Push, Env, InitSettings, and Setup into a single type parameter.
 *
 * @template S - Settings configuration type
 * @template M - Mapping configuration type
 * @template P - Push function signature (flexible to support HTTP handlers, etc.)
 * @template E - Environment dependencies type
 * @template I - InitSettings configuration type (user input)
 * @template U - Setup options type (provisioning options for `walkeros setup`)
 */
export interface Types<
  S = unknown,
  M = unknown,
  P = Elb.Fn,
  E = BaseEnv,
  I = S,
  U = unknown,
  C = unknown,
> {
  settings: S;
  initSettings: I;
  mapping: M;
  push: P;
  env: E;
  setup: U;
  credentials: C;
}

/**
 * Generic constraint for Types - ensures T has required properties for indexed access
 */
export type TypesGeneric = {
  settings: any;
  initSettings: any;
  mapping: any;
  push: any;
  env: any;
  setup: any;
  credentials: any;
};

/**
 * Type extractors for consistent usage with Types bundle
 */
export type Settings<T extends TypesGeneric = Types> = T['settings'];
export type InitSettings<T extends TypesGeneric = Types> = T['initSettings'];
export type Mapping<T extends TypesGeneric = Types> = T['mapping'];
export type Push<T extends TypesGeneric = Types> = T['push'];
export type Env<T extends TypesGeneric = Types> = T['env'];
export type SetupOptions<T extends TypesGeneric = Types> = T['setup'];
export type Credentials<T extends TypesGeneric = Types> = T['credentials'];

/**
 * Inference helper: Extract Types from Instance
 */
export type TypesOf<I> = I extends Instance<infer T> ? T : never;

export interface Config<
  T extends TypesGeneric = Types,
> extends WalkerOSMapping.Config<Mapping<T>> {
  /** Implementation-specific configuration passed to the init function. */
  settings?: InitSettings<T>;
  /**
   * Optional, strictly-typed credentials slot. Back it with a managed secret
   * via `$secret.NAME` (credentials use `$secret`, not `$env`). The package
   * defines the shape via `Types['credentials']`. `settings.<sdk>` stays the
   * escape hatch for raw SDK options.
   */
  credentials?: Credentials<T>;
  /** Runtime dependencies injected by the collector (push, command, logger, etc.). */
  env?: Env<T>;
  /** Source identifier; defaults to the InitSources object key. */
  id?: string;
  /** Logger configuration (level, handler) to override the collector's defaults. */
  logger?: Logger.Config;
  /**
   * Respond-first acknowledgement for response-producing server sources.
   *
   * `true` responds 2xx ("accepted") before the event is delivered to the
   * collector, so the client is not blocked on backend delivery; `false`
   * waits for delivery to settle before responding and lets the response
   * reflect the outcome. A record configures this per source-defined key:
   * the express source keys it by HTTP method (`GET`/`POST`) and defaults
   * to `{ GET: false, POST: true }`, so a step can serve real content on
   * GET while POST acks fast. A 2xx means "accepted", not "delivered".
   *
   * Browser and dataLayer sources have no HTTP response to defer and ignore
   * this flag. Defaults are per source type.
   */
  async?: boolean | Record<string, boolean>;
  /** Mark as primary source; its push function becomes the exported `elb` from startFlow. */
  primary?: boolean;
  /** Collector events (e.g., `['consent']`) that must fire before the source receives on() calls; init and event capture are not delayed. */
  require?: string[];
  /**
   * Provisioning options for `walkeros setup`. `boolean | object`.
   * Triggered only by explicit CLI invocation; never automatic.
   */
  setup?: boolean | SetupOptions<T>;
  /**
   * Ingest metadata extraction mapping.
   * Extracts values from the normalized `Scope` the source built, using
   * walkerOS mapping syntax. Extracted data flows to transformers and
   * destinations. Paths resolve against the scope's fields, with no prefix.
   *
   * @example
   * ingest: {
   *   map: {
   *     ip: { key: 'ip' },
   *     ua: { key: 'headers.user-agent' },
   *     origin: { key: 'headers.origin' }
   *   }
   * }
   */
  ingest?: WalkerOSMapping.Data;
  /** Completely skip this source: no init, no event capture. */
  disabled?: boolean;
  /**
   * Init lifecycle flag. Set by the collector to `true` after `Instance.init()`
   * has been called. Used together with `require` to gate `on()` delivery:
   * lifecycle events are queued in `Instance.queueOn` until both
   * `config.init === true` and `config.require` is empty/absent, then replayed.
   */
  init?: boolean;
  /** Declarative store get/set operations applied around this source. */
  state?: import('./state').State | import('./state').State[];
}

export type PartialConfig<T extends TypesGeneric = Types> = Config<
  Types<
    Partial<Settings<T>> | Settings<T>,
    Partial<Mapping<T>> | Mapping<T>,
    Push<T>,
    Env<T>,
    InitSettings<T>,
    SetupOptions<T>,
    Credentials<T>
  >
>;

export interface Instance<T extends TypesGeneric = Types> {
  type: string;
  config: Config<T>;
  setup?: SetupFn<Config<T>, Env<T>>;
  push: Push<T>;
  destroy?: DestroyFn<Config<T>, Env<T>>;
  on?(
    event: On.Types,
    context?: unknown,
  ): void | boolean | Promise<void | boolean>;
  /**
   * Optional setup hook. Called by the collector eagerly after all source
   * factories have run, regardless of `config.require`. Use for prep work
   * such as draining a pre-init window queue or attaching DOM listeners.
   * The collector still gates `on()` delivery, and `Collector.push`
   * enforces `allowed`/consent at the destination layer.
   */
  init?: () => void | Promise<void>;
  /**
   * Lifecycle event queue. Populated by `onApply` when the source is not
   * yet started (`config.init !== true` or `config.require` non-empty).
   * Flushed by the collector when the source becomes started.
   */
  queueOn?: Array<{ type: On.Types; data: unknown }>;
}

/**
 * Per-scope environment passed to the body of `Source.Context.withScope`.
 *
 * Each call to `withScope` builds a fresh `ScopeEnv` whose `push` captures
 * the per-scope `ingest` and `respond`. Concurrent scopes cannot crosstalk:
 * each one carries its own ingest and respond all the way through the
 * pipeline. Server sources MUST use `withScope` per inbound request; sources
 * with a single logical scope (browser tab lifetime, dataLayer) may skip it
 * and use the factory-scope `env.push` directly.
 */
export type ScopeEnv<T extends TypesGeneric = Types> = Env<T> & {
  /** Per-scope push: captures the scope's ingest and respond for this call. */
  push: Collector.PushFn;
  /** Ingest metadata extracted from the raw scope input (if config.ingest is set). */
  ingest: Ingest;
  /** Respond function bound to this scope (undefined for scopes without a response). */
  respond?: RespondFn;
};

/**
 * The normalized shape every source builds from its platform's request before
 * calling withScope. Downstream config.ingest mappings, transformers and
 * destinations read this shape and nothing else, so a mapping written once
 * resolves the same on every source.
 *
 * A value a platform does not supply is never guessed. The optional fields
 * (`ip`, `rawBody`) are simply absent there; the required fields carry a
 * documented empty value instead (`url` is `''` when the platform cannot form
 * one). `raw` carries the untouched platform object for the cases normalization
 * deliberately does not cover.
 */
export interface Scope {
  /** Uppercase HTTP method. */
  method: string;
  /** Absolute request URL when the platform knows it, else ''. */
  url: string;
  /** Pathname only, no query string, leading slash. */
  path: string;
  /** Query parameters. Repeated keys joined with ','. */
  query: Record<string, string>;
  /** Header bag. Keys lowercased. Repeated values joined with ', '. */
  headers: Record<string, string>;
  /** Parsed body when it parses as JSON, the raw string when it does not, undefined when there is none. */
  body: unknown;
  /** The body as received, as text, before parsing. Absent when there is none. */
  rawBody?: string;
  /** Client IP as the platform reports it. Absent when the platform does not report one. */
  ip?: string;
  /** The untouched platform object. Escape hatch, never read by walkerOS itself. */
  raw: unknown;
}

/**
 * Context provided to source init function.
 * Extends base context with source-specific properties.
 */
export interface Context<
  T extends TypesGeneric = Types,
> extends BaseContext.Base<Partial<Config<T>>, Env<T>> {
  id: string;
  /**
   * Bind ingest and respond to a single scope of work (e.g. one inbound
   * HTTP request, one queue message). Builds a fresh `Ingest` from the
   * normalized scope via `config.ingest` mapping, wires the per-scope
   * `respond`, and invokes `body(scopeEnv)` with a push function that
   * captures both.
   *
   * Server sources normalize their platform's request into a `Scope` first,
   * then call this once per inbound request:
   *
   * ```ts
   * const scope = buildScope(req);
   *
   * await context.withScope(scope, createRespond(sender), async (env) => {
   *   for (const event of toEventList(scope.body)) await env.push(event);
   * });
   * ```
   *
   * Browser sources with a single tab-lifetime scope may skip `withScope`
   * and use `env.push` directly.
   *
   * @param rawScope - The normalized scope the source built from its
   *   platform's request. Pass `undefined` if no ingest mapping applies.
   * @param respond - Per-scope respond function, or `undefined` if the
   *   scope produces no response.
   * @param body - Async callback receiving the per-scope env.
   * @returns The body's return value.
   */
  withScope: <R>(
    rawScope: Scope | undefined,
    respond: RespondFn | undefined,
    body: (env: ScopeEnv<T>) => Promise<R>,
  ) => Promise<R>;
}

export type Init<T extends TypesGeneric = Types> = (
  context: Context<T>,
) => Instance<T> | Promise<Instance<T>>;

export type InitSource<T extends TypesGeneric = Types> = {
  code: Init<T>;
  config?: Partial<Config<T>>;
  env?: Partial<Env<T>>;
  primary?: boolean;
  next?: Route;
  before?: Route;
  /**
   * Replace the collector at the END of this source's pipeline.
   *
   * A terminus receives the event exactly as the source emitted it and the
   * entire pipeline is skipped: no `before`/`next` chains, no source `cache`,
   * no `state`, no `mapping`, no minted span id, no per-source ingest, no
   * `respond`, no `status.sources` counting and no observability records.
   *
   * This is a TOTAL bypass, deliberately, so there is one thing to know rather
   * than a list of exceptions. It exists for deterministic capture at the
   * source→collector boundary (step examples, dev tooling). Production flows
   * leave it unset. Runtime-only: stored-flow validation rejects unknown
   * source keys, so a persisted flow cannot carry it.
   */
  terminus?: Collector.PushFn;
  cache?: import('./cache').Cache;
  state?: import('./state').State | import('./state').State[];
};

/**
 * Sources configuration for collector.
 * Maps source IDs to their initialization configurations.
 */
export interface InitSources {
  [sourceId: string]: InitSource<any>;
}

/** One typed source entry for `startFlow`; the rules are in `types/util.ts`. */
export type InitSourceEntry<T extends TypesGeneric> = TypedStepEntry<
  InitSource<T>,
  InitSource<ConfigTypes<T>>,
  InitSource<TypesGeneric>
>;

/** Typed counterpart of `InitSources` for `startFlow`; the rules are in `types/util.ts`. */
export type InitSourcesOf<S> = {
  [K in keyof S]: InitSourceEntry<EntryTypes<S[K], TypesGeneric, Types>>;
};

/**
 * Renderer hint for source simulation UI.
 * - 'browser': Source needs a real DOM (iframe with live preview)
 * - 'codebox': Source uses a JSON/code editor (default)
 */
export type Renderer = 'browser' | 'codebox';

/**
 * Typed accessor for sources registered on a collector.
 *
 * The collector's `sources` bag indexes to `Source.Instance` (defaults erase
 * the generic), which collapses the source's declared `push` signature to
 * `Elb.Fn`. Use this helper at the call site to recover the narrow type
 * without casts.
 *
 * @example
 * type TestSourceTypes = Source.Types<unknown, unknown, TestPushFn>;
 * const src = getSource<TestSourceTypes>(collector, 'testSource');
 * await src.push({ method: 'GET', path: '/api/data' }); // typed!
 *
 * @throws Error with message `Source not found: <id>` when the id is unknown.
 */
export function getSource<T extends TypesGeneric = Types>(
  collector: { sources: { [id: string]: Instance<any> } },
  id: string,
): Instance<T> {
  const source = collector.sources[id];
  if (!source) {
    throw new Error(`Source not found: ${id}`);
  }
  // Single, contained narrowing. The runtime instance was constructed with
  // generic T at init time; the bag erased the parameter. We're restoring
  // information that already exists at runtime.
  return source as unknown as Instance<T>;
}
