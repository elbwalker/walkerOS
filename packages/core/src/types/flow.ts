/**
 * Flow Configuration System (v4)
 *
 * Core types for walkerOS unified configuration.
 * Platform-agnostic, runtime-focused.
 *
 * The Flow system enables "one config to rule them all" - a single
 * walkeros.config.json file that manages multiple flows
 * (web_prod, web_stage, server_prod, etc.) with shared configuration
 * and reusable variables.
 *
 * Single declaration merge: `Flow` is both the interface for one flow
 * and the namespace holding all related types.
 *
 * ## Connection Rules
 *
 * Sources use `next` to connect to transformers (pre-collector chain).
 * Sources use `before` for consent-exempt pre-source preprocessing
 * (decode, validate, authenticate raw input before the source.next chain).
 *
 * The collector uses `next` for its own chain: it runs once per completed
 * event, before the destination fan-out, so a `stop` there drops the event
 * for every destination.
 *
 * Destinations use `before` to connect to transformers (per-destination chain).
 * Destinations use `next` for post-push processing.
 *
 * Transformers use `next` to chain to other transformers. The same transformer
 * pool is shared by both pre-collector and post-collector chains.
 *
 * The collector is never referenced as a target in connections. It sits
 * between the source chain and the destination chains automatically.
 *
 * Circular member `next` references are cut at runtime by the chain
 * runner's cycle guard (`advanceChain`) and bounded by its path cap.
 *
 * ```
 * Source → [before → Preprocessing] → [next → Transformer chain] → Collector → [collector.next → Transformer chain] → [before → Transformer chain] → Destination → [next → Post-push]
 * ```
 *
 * @packageDocumentation
 */

import type { Collector } from '.';
import type { Cache, EventCacheRule, StoreCacheRule } from './cache';
import type { Route } from './transformer';
import type { State } from './state';
import type { Config as DestinationConfig } from './destination';
import type { Config as MappingConfig } from './mapping';
import type { ValidateEvents, JsonSchema } from './validate';

/**
 * Single flow configuration.
 *
 * Represents one deployment target (e.g., web_prod, server_stage).
 * Platform is determined by `config.platform` ('web' | 'server').
 *
 * Variables cascade (resolveFlowSettings): step > flow > root config.
 * "step" applies uniformly to source, destination, transformer, and store.
 */
export interface Flow {
  /** Per-flow configuration: platform, url, settings, bundle. */
  config?: Flow.Config;

  /**
   * Source configurations (data capture).
   *
   * Sources capture events from various origins:
   * - Browser DOM interactions (clicks, page views)
   * - DataLayer pushes
   * - HTTP requests (server-side)
   * - Cloud function triggers
   *
   * Key = unique source identifier (arbitrary)
   * Value = source reference with package and config
   */
  sources?: Record<string, Flow.Source>;

  /**
   * Destination configurations (data output).
   *
   * Destinations send processed events to external services:
   * - Google Analytics (gtag)
   * - Meta Pixel (fbq)
   * - Custom APIs
   * - Data warehouses
   *
   * Key = unique destination identifier (arbitrary)
   * Value = destination reference with package and config
   */
  destinations?: Record<string, Flow.Destination>;

  /**
   * Transformer configurations (event transformation).
   *
   * Pre-collector (source.next), collector-level (collector.next, once per
   * event for every destination) or per destination (destination.before).
   *
   * Key = unique transformer identifier (referenced by any chain field)
   * Value = transformer reference with package and config
   */
  transformers?: Record<string, Flow.Transformer>;

  /**
   * Store configurations (key-value storage).
   *
   * Stores provide key-value storage consumed by sources, transformers,
   * and destinations via env injection. Referenced using $store.storeId
   * prefix in env values.
   *
   * Key = unique store identifier (arbitrary)
   * Value = store reference with package and config
   */
  stores?: Record<string, Flow.Store>;

  /**
   * Collector configuration (event processing).
   *
   * The collector is the central event processing engine.
   * Configuration includes consent management, global properties,
   * user identification, and processing rules.
   */
  collector?: Collector.InitConfig;

  /**
   * Flow-level variables.
   * Override root variables; overridden by source/destination variables.
   */
  variables?: Flow.Variables;
}

export namespace Flow {
  /**
   * Complete multi-flow configuration.
   * Root type for walkeros.config.json files.
   *
   * If only one flow exists, it's auto-selected without --flow flag.
   * Convention: use "default" as the flow name for single-flow configs.
   *
   * @example
   * ```json
   * {
   *   "version": 4,
   *   "$schema": "https://walkeros.io/schema/flow/v4.json",
   *   "variables": { "CURRENCY": "USD" },
   *   "flows": {
   *     "default": { "config": { "platform": "web" } }
   *   }
   * }
   * ```
   */
  export interface Json {
    /** Configuration schema version. */
    version: 4;

    /**
     * JSON Schema reference for IDE validation.
     * @example "https://walkeros.io/schema/flow/v4.json"
     */
    $schema?: string;

    /**
     * Folders to include in the bundle output.
     * Copied to dist/ during bundle, available at runtime for both local and Docker execution.
     *
     * Use for credential files, configuration, or other runtime assets.
     * Paths are relative to the config file location.
     * Default: `["./shared"]` if the folder exists, otherwise `[]`.
     */
    include?: string[];

    /**
     * Shared variables for interpolation.
     * Resolution: destination/source > flow > root.
     * Syntax: $var.name
     */
    variables?: Variables;

    /**
     * Data contract definition.
     * Entity → action keyed JSON Schema with additive inheritance.
     */
    contract?: Contract;

    /**
     * Named flow configurations.
     * If only one flow exists, it's auto-selected.
     */
    flows: Record<string, Flow>;
  }

  /**
   * Per-flow configuration block.
   *
   * Groups platform identity, optional public URL, arbitrary settings bag,
   * and bundle (build-time) configuration.
   */
  export interface Config {
    /**
     * Platform identity for this flow.
     * - `web` builds to IIFE format, ES2020 target, browser platform.
     * - `server` builds to ESM format, Node 20 target, node platform.
     */
    platform: 'web' | 'server';

    /**
     * Public URL where this flow is reachable (for cross-flow `$flow.X.url` references).
     * Set explicitly by the user; the deployment process does not auto-populate it.
     */
    url?: string;

    /**
     * Arbitrary key-value settings consumed by the platform runtime.
     *
     * For web: `windowCollector` names the global the collector instance is
     * assigned to (default `walkerOS`); it must be a JavaScript identifier.
     * For server: reserved for future server-specific options.
     *
     * The browser source is the single writer of `window[settings.elb]`: name
     * the `elb` global with the browser source's `config.settings.elb`. A
     * `windowElb` key here is forwarded onto that field during bundling.
     *
     * This is a free-form bag.
     */
    settings?: Settings;

    /**
     * Bundle configuration: NPM packages to include, transitive dependency
     * overrides, and extra trace includes for server bundles.
     * Consumed by the CLI bundler at build time.
     */
    bundle?: Bundle;
  }

  /**
   * Reusable values referenced via `$var.name` (with optional deep paths).
   * Whole-string references preserve native type; inline interpolation requires scalars.
   */
  export type Variables = Record<string, unknown>;

  /**
   * Free-form settings bag inside `Flow.Config.settings`.
   * Mirrors the package settings convention (arbitrary keys).
   */
  export type Settings = Record<string, unknown>;

  /**
   * Bundle configuration for a flow.
   *
   * Groups all build-time bundling concerns: NPM packages to include,
   * transitive dependency overrides, and extra trace includes (server only).
   * Consumed by the CLI bundler.
   *
   * The `flow.config.bundle.external` sub-field is no longer supported
   * (replaced by nft tracing in @walkeros/cli@4.x).
   */
  export interface Bundle {
    /** NPM packages to bundle, keyed by package name. */
    packages?: Record<string, BundlePackage>;

    /**
     * Transitive dependency version pins.
     *
     * Maps package name to version spec. Applied during bundle package install
     * to force transitive dependencies to a specific version. Useful for
     * resolving conflicts between packages that depend on incompatible
     * versions of a shared dependency.
     *
     * @example
     * ```json
     * {
     *   "@amplitude/analytics-types": "2.11.1"
     * }
     * ```
     */
    overrides?: Record<string, string>;

    /**
     * Extra paths the bundler must include in the trace output.
     *
     * Each entry is either a literal path or a glob (matched via picomatch),
     * resolved against the bundler's install root. Use as an escape hatch
     * when the file tracer cannot statically discover an asset (e.g.,
     * dynamic require, runtime configuration files).
     *
     * Server flows only.
     */
    traceInclude?: string[];

    /**
     * Declared build-time values for web `$env` references.
     *
     * Web flows resolve `$env.NAME` when the bundle is built and inline the
     * value. This map is the declared set the build resolves against, so the
     * same config bundles identically wherever it is built. A local CLI build
     * layers it over the shell environment; a hosted build uses it alone.
     * Server flows ignore it: their `$env` references are read at runtime.
     *
     * Values are inlined into public web bundles. Never put secrets here.
     *
     * @example
     * ```json
     * { "GA4_MEASUREMENT_ID": "G-XXXXXXX" }
     * ```
     */
    env?: Record<string, string>;

    /**
     * Web flows this server flow serves.
     *
     * The key is a web flow's key in the same file, the value the path of its
     * built file in the server's output folder: bare file names joined by
     * `/`. Building the server flow builds each listed web flow there. The
     * value is a file location, never a public path: the flow's own routes
     * and its fs store decide how the file is served. Keys and values are
     * read as written, never resolved as references.
     *
     * Server flows only.
     *
     * @example
     * ```json
     * { "casamoda": "casamoda/walker.js", "venti": "venti/track.js" }
     * ```
     */
    flows?: Record<string, string>;
  }

  /**
   * Single bundle package entry.
   */
  export interface BundlePackage {
    /** Version specifier (e.g., 'latest', '^2.0.0', '2.1.3'). */
    version?: string;
    /** Named imports to expose from the package. */
    imports?: string[];
    /** Local path to package directory (takes precedence over version). */
    path?: string;
  }

  /**
   * Inline code definition for sources/destinations/transformers/stores.
   * Used instead of `package` when defining inline functions.
   */
  export interface Code {
    /** "$code:..." function (required). */
    push: string;
    /** Optional instance type identifier. */
    type?: string;
    /** Optional "$code:..." init function. */
    init?: string;
    /** Optional "$code:..." batch push function (destinations). */
    pushBatch?: string;
    /** Optional "$code:..." event handler (`on('consent')` and others). */
    on?: string;
    /** Optional "$code:..." destroy function. */
    destroy?: string;
  }

  /**
   * Source reference with inline package syntax.
   *
   * References a source package and provides configuration.
   * The package is automatically downloaded and imported during build.
   * Alternatively, use `code` (string or inline Code) for inline code execution.
   */
  export interface Source {
    /**
     * Package specifier with optional version.
     *
     * Formats:
     * - `"@walkeros/web-source-browser"` - latest
     * - `"@walkeros/web-source-browser@2.0.0"` - exact
     * - `"@walkeros/web-source-browser@^2.0.0"` - semver range
     *
     * Optional when `code` is used for inline code execution.
     */
    package?: string;

    /**
     * Inline code definition (object form only).
     *
     * Object: `{push, type?, init?, pushBatch?, on?, destroy?}` for inline code definition.
     * For named-export selection from a package, use the `import` field with `package`.
     */
    code?: Code;

    /**
     * Named export from `package` to import as this source's implementation.
     *
     * Requires `package` to be set. Mutually exclusive with `code`.
     *
     * - Top-level identifier only: `/^[A-Za-z_$][A-Za-z0-9_$]*$/`. No dotted paths.
     * - `package: "X"` alone (no `import`, no `code`) loads X's default export.
     * - `package: "X"` + `import: "fooFactory"` loads named export `fooFactory` from X.
     *
     * @example
     * ```json
     * { "package": "@walkeros/web-source-browser", "import": "sourceBrowser" }
     * ```
     */
    import?: string;

    /**
     * Source-specific configuration. Structure depends on the source package.
     * Passed to the source's initialization function.
     */
    config?: unknown;

    /**
     * Source environment configuration.
     * Environment-specific settings merged with default source environment.
     */
    env?: unknown;

    /**
     * Mark as primary source (provides main ELB).
     *
     * The primary source's ELB function is returned by `startFlow()`.
     * Only one source should be marked as primary per flow.
     *
     * @default false
     */
    primary?: boolean;

    /**
     * First transformer in pre-source chain (consent-exempt).
     *
     * Runs before source.next chain. Consent-exempt because no analytics
     * event exists yet - these transformers handle transport-level preprocessing
     * (decode, validate, authenticate, normalize raw input).
     * Raw request data is available in context.ingest.
     */
    before?: Route;

    /**
     * First transformer in pre-collector chain.
     *
     * Name of the transformer to execute after this source captures an event.
     * Creates a pre-collector transformer chain. Chain ends at the collector.
     * If omitted, events route directly to the collector.
     * Can be an array: its members run in order, and each member's own `next`
     * runs right after that member.
     */
    next?: Route;

    /** Cache configuration for this source. */
    cache?: Cache<EventCacheRule>;

    /** Declarative store get/set. Paths resolve against `{ event, ingest }`. */
    state?: State | State[];

    /**
     * Source-level variables (highest priority in cascade).
     * Overrides flow and root variables.
     */
    variables?: Variables;

    /**
     * Named examples for testing and documentation.
     * Stripped during flow resolution (not included in bundles).
     */
    examples?: StepExamples;
  }

  /**
   * Destination reference with inline package syntax.
   *
   * References a destination package and provides configuration.
   * Structure mirrors `Flow.Source` for consistency.
   */
  export interface Destination {
    /** Package specifier with optional version. Optional when `code` is provided. */
    package?: string;

    /**
     * Inline code definition (object form only).
     *
     * Object: `{push, type?, init?, pushBatch?, on?, destroy?}` for inline code definition.
     * For named-export selection from a package, use the `import` field with `package`.
     */
    code?: Code;

    /**
     * Named export from `package` to import as this destination's implementation.
     * See `Flow.Source.import` for full rules.
     *
     * @example
     * ```json
     * { "package": "@walkeros/web-destination-gtag", "import": "destinationGtag" }
     * ```
     */
    import?: string;

    /**
     * Destination-specific configuration. Typically includes:
     * - settings: API keys, IDs, endpoints
     * - mapping: Event transformation rules
     * - consent: Required consent states
     * - policy: Processing rules
     */
    config?: unknown;

    /** Destination environment configuration, merged with default destination environment. */
    env?: unknown;

    /**
     * First transformer in this destination's chain.
     *
     * Name of the transformer to execute before sending events to this destination.
     * If omitted, events are sent directly from the collector.
     * Can be an array for explicit chain control.
     */
    before?: Route;

    /**
     * First transformer in post-push chain.
     *
     * Runs after destination.push completes. The push response is available
     * at context.ingest._response. Consent is inherited from the destination
     * gate - no separate consent check needed.
     */
    next?: Route;

    /** Cache configuration for this destination. */
    cache?: Cache<EventCacheRule>;

    /** Declarative store get/set. Paths resolve against `{ event, ingest }`. */
    state?: State | State[];

    /** Destination-level variables (highest priority in cascade). */
    variables?: Variables;

    /**
     * Named examples for testing and documentation.
     * Stripped during flow resolution.
     */
    examples?: StepExamples;
  }

  /**
   * Transformer reference with inline package syntax.
   *
   * Transformers transform events in the pipeline between sources and destinations.
   * Alternatively, use `code` for inline code execution.
   */
  export interface Transformer {
    /** Package specifier with optional version. Optional when `code` is provided. */
    package?: string;

    /**
     * Inline code definition (object form only).
     *
     * Object: `{push, type?, init?, pushBatch?, on?, destroy?}` for inline code definition.
     * For named-export selection from a package, use the `import` field with `package`.
     */
    code?: Code;

    /**
     * Named export from `package` to import as this transformer's implementation.
     * See `Flow.Source.import` for full rules.
     *
     * @example
     * ```json
     * { "package": "@walkeros/transformer-ga4", "import": "transformerGa4" }
     * ```
     */
    import?: string;

    /** Transformer-specific configuration. Structure depends on the package. */
    config?: unknown;

    /** Transformer environment configuration. */
    env?: unknown;

    /**
     * Pre-transformer chain.
     *
     * Runs before this transformer's push function.
     * Enables pre-processing or context loading before the main transform.
     * Uses the same chain resolution as source.next and destination.before.
     */
    before?: Route;

    /**
     * Next transformer in chain.
     *
     * Name of the next transformer to execute after this one.
     * In a pre-collector chain (source.next), terminates at the collector.
     * In collector.next, terminates at the destination fan-out.
     * In a destination chain (destination.before), terminates at the destination.
     * If omitted, the chain ends and control passes to the next pipeline stage.
     * Array values define an explicit chain; a member's own `next` is
     * inserted right after it. Circular references are cut at runtime by the
     * chain runner's cycle guard (`advanceChain`).
     */
    next?: Route;

    /** Cache configuration for this transformer. */
    cache?: Cache<EventCacheRule>;

    /** Declarative store get/set. Paths resolve against `{ event, ingest }`. */
    state?: State | State[];

    /**
     * Event mapping for a code-free transformer. The collector synthesizes a
     * push that applies it to the event (a rule with `ignore: true` drops it).
     */
    mapping?: MappingConfig;

    /** Transformer-level variables (highest priority in cascade). */
    variables?: Variables;

    /**
     * Named examples for testing and documentation.
     * Stripped during flow resolution.
     */
    examples?: StepExamples;
  }

  /**
   * Store reference with inline package syntax.
   *
   * Stores provide key-value storage consumed by other components via env.
   * Unlike sources/transformers/destinations, stores have no chain properties
   * (no `next` or `before`) - they are passive infrastructure.
   */
  export interface Store {
    /** Package specifier with optional version. Optional when `code` is provided. */
    package?: string;

    /**
     * Inline code definition (object form only).
     *
     * Object: `{push, type?, init?, pushBatch?, on?, destroy?}` for inline code definition.
     * For named-export selection from a package, use the `import` field with `package`.
     */
    code?: Code;

    /**
     * Named export from `package` to import as this store's implementation.
     * See `Flow.Source.import` for full rules.
     *
     * @example
     * ```json
     * { "package": "@walkeros/server-store-fs", "import": "storeFs" }
     * ```
     */
    import?: string;

    /** Store-specific configuration. */
    config?: unknown;

    /** Store environment configuration. */
    env?: unknown;

    /**
     * Cache configuration for this store.
     *
     * When present, the collector wraps the bare store with a cache layer
     * (read-through, write-through, single-flight). The cache layer may
     * recursively delegate to another store via `cache.store`.
     */
    cache?: Cache<StoreCacheRule>;

    /** Store-level variables (highest priority in cascade). */
    variables?: Variables;

    /**
     * Named examples for testing and documentation.
     * Stripped during flow resolution.
     */
    examples?: StepExamples;
  }

  /**
   * Discriminator for the four step kinds in a Flow.
   *
   * Single source of truth for code that branches on step kind (bundler
   * codegen, validators, CLI helpers).
   */
  export type StepKind = 'Source' | 'Transformer' | 'Destination' | 'Store';

  /**
   * Union of the four step interfaces.
   *
   * Use this where a function accepts "any step in a flow", e.g. a
   * shared `validateReference` that branches on `StepKind` without
   * narrowing to one specific shape.
   */
  export type Step = Source | Transformer | Destination | Store;

  /**
   * Named contract map.
   * Each key is a contract name, each value is a contract rule.
   *
   * @example
   * ```json
   * {
   *   "default": { "globals": { ... }, "consent": { ... } },
   *   "web": { "extend": "default", "events": { ... } },
   *   "server": { "extend": "default", "events": { ... } }
   * }
   * ```
   */
  export type Contract = Record<string, ContractRule>;

  /**
   * A single named contract rule.
   *
   * All sections are optional. Sections mirror WalkerOS.Event fields:
   * globals, context, custom, user, consent.
   * Entity-action schemas live under `events`.
   *
   * Use `extend` to inherit from another named contract (additive merge).
   */
  export interface ContractRule {
    /** Inherit from another named contract entry. */
    extend?: string;
    /** Contract revision marker. */
    tagging?: number;
    /** Human-readable note. */
    description?: string;
    /** Entity-action keyed JSON Schemas (wildcard fallback at runtime). */
    events?: ValidateEvents;
    /** JSON Schema for the full event. */
    schema?: JsonSchema;
  }

  /**
   * JSON Schema object for contract rule validation.
   * Standard JSON Schema with description/examples annotations.
   * Compatible with AJV for runtime validation.
   */
  export type ContractSchema = Record<string, unknown>;

  /**
   * Contract action entries keyed by action name.
   * Each value is a JSON Schema describing the expected WalkerOS.Event shape.
   * Use "*" as wildcard for all actions of an entity.
   */
  export type ContractActions = Record<string, ContractSchema>;

  /**
   * Entity-action event map used inside contracts.
   * Keyed by entity name, each value is an action map.
   * Use "*" as wildcard for all entities or all actions.
   */
  export type ContractEvents = Record<string, ContractActions>;

  /**
   * Walker command names that a step example can invoke instead of pushing
   * its `in` as a regular event. Mirrors the `elb('walker <command>', ...)`
   * surface in `WalkerCommands` (see types/elb.ts).
   *
   * - `config` - update collector config (maps to `elb('walker config', in)`)
   * - `consent` - update consent state (maps to `elb('walker consent', in)`)
   * - `user` - update user identification (maps to `elb('walker user', in)`)
   * - `run` - fire run state (maps to `elb('walker run', in)`)
   *
   * Note: `walker destination`, `walker hook`, and `walker on` are
   * intentionally excluded - they configure wiring, not test data.
   */
  export type StepCommand = 'config' | 'consent' | 'user' | 'run';

  /** One observable effect: function/method call (`[callable, ...args]`) or return value (`['return', value]`). */
  export type StepEffect = readonly [callable: string, ...args: unknown[]];

  /** The effects a step produces, in execution order. Empty = no observable effect (filtered, passthrough). */
  export type StepOut = readonly StepEffect[];

  /** How a kit boundary answers one request. */
  export interface StepAnswer {
    status?: number;
    body?: unknown;
    /** The status text, which failure answers use to echo a canary. */
    statusText?: string;
    /** A network error, or no answer at all. */
    error?: 'network' | 'timeout';
    /** Answer one macrotask late (the floating-send check). */
    late?: boolean;
  }

  /** Records one request at the kit boundary; returns its answer and marks it settled. */
  export type StepRecord = (effect: StepEffect) => {
    answer: StepAnswer;
    settle: () => void;
  };

  /**
   * The browser page a web step runs on in the conformance kit and the
   * examples runner. `@walkeros/web-core/dev` implements it as `page`.
   */
  export interface StepPage {
    open(record: StepRecord): StepPageSession;
  }

  /** One run on the page, from `open` to `close`. */
  export interface StepPageSession {
    /** Page globals merged over an examples env's `push` (the document). */
    globals: Record<string, unknown>;
    /**
     * Scripts added since `open`, with and without the loadVendor marker.
     * A marked script loads (`load`, once) unless `failScripts` fails it.
     */
    scripts(): { marked: number; unmarked: number };
    /** Fire `error` on every marked script, loaded or not (kit item 2, vendor-global). */
    failScripts(): void;
    /** Restore the stubs and remove the scripts added since `open`. */
    close(): void;
  }

  /**
   * Named example pair for a step.
   * `in` is the input to the step, `out` is the expected output.
   *
   * When `command` is set, the test runner invokes
   * `elb('walker <command>', in)` instead of pushing `in` as a regular event.
   * When `command` is absent (default), `in` is pushed as a normal event via
   * `elb(event)`.
   */
  /**
   * A named step example. `TSettings` and `TConfig` let a package type the
   * example's own `settings` and `config` with its step's types.
   */
  export interface StepExample<TSettings = unknown, TConfig = unknown> {
    /** Human-readable title (overrides camelCase-to-spaced default heading in docs). */
    title?: string;
    description?: string;
    /**
     * Whether this example is meant for public consumption (docs, UI, MCP default output).
     * Defaults to `true`. Set to `false` for test-only fixtures that should stay out of
     * user-facing surfaces but still run in test suites and remain available to
     * `flow_simulate` / CLI `--simulate`. A failure example (`public: false`
     * with an `outcome`) is still listed on the docs page under "When it
     * fails", by its title, description and outcome; its fixture `in` is
     * never shown.
     */
    public?: boolean;
    in?: unknown;
    /** Trigger metadata for sources - type and options for the trigger call. */
    trigger?: {
      /** Which mechanism to activate (e.g., 'click', 'POST', 'load'). */
      type?: string;
      /** Mechanism-specific options (e.g., CSS selector, threshold). */
      options?: unknown;
    };
    mapping?: unknown;
    out?: StepOut;
    /**
     * Invoke a walker command with `in` instead of pushing `in` as an event.
     * When set, the test runner calls `elb('walker <command>', in)`.
     * When absent (default), `in` is pushed as a regular event.
     */
    command?: StepCommand;
    /**
     * The reported outcome of a failure or queue example (`public: false`):
     * the step's status in the push result and its reason code. Absent means
     * the step must not fail. The docs page lists every example with an
     * outcome under "When it fails" by title, description and outcome, so it
     * needs a reader-facing `description` (the docs build fails without one);
     * its fixture `in` is never shown.
     */
    outcome?: StepOutcome;
    /** What the boundary answers for this example (a failure fixture). */
    respond?: StepRespond;
    /**
     * The step settings this example runs with, merged over the run's own
     * one level deep: each top-level key replaces the run's. An init example
     * (no `in`, no `command`) runs on these alone. In a flow they go into the
     * step's `config.settings`.
     */
    settings?: TSettings;
    /**
     * Step config keys this example runs with (`before`, `include`,
     * `consent`, or any other key the step's config takes), each replacing
     * the run's. The example's rule stays in `mapping`. An example without
     * an `in` or `command` is an init example: its `out` is the calls the
     * step makes while it initializes with these.
     */
    config?: TConfig;
  }

  /** How a failure or queue example is reported in the push result. */
  export interface StepOutcome {
    status: 'failed' | 'queued';
    code: string;
    retryable?: boolean;
  }

  /**
   * The boundary's answer to the request an example makes: an HTTP status and
   * body, or a network error or a timeout instead of a response.
   */
  export interface StepRespond {
    status?: number;
    body?: unknown;
    error?: 'network' | 'timeout';
  }

  /** Named step examples keyed by scenario name. */
  export type StepExamples = Record<string, StepExample>;

  /**
   * The settings a package needs to deliver, published as `examples.minimal`
   * (for a package with several exports, as `exportExamples.<export>.minimal`).
   * `composeQuickstart` turns it into the install line, the integrated code
   * and a complete flow; the conformance kit runs it.
   */
  export interface MinimalExample {
    /**
     * Only the settings the schema requires, plus any that `init` refuses to
     * start without under `config`. A secret holds a placeholder value that
     * satisfies the schema; generated code never shows it.
     */
    settings: Record<string, unknown>;
    /**
     * Server destinations: settings keys that hold credentials, mapped to the
     * secret name the reader sets (`A-Z`, `0-9` and `_`), for example
     * `{ accessToken: 'META_ACCESS_TOKEN' }`. Generated code reads them as
     * `process.env.<NAME>` (integrated) and `$secret.<NAME>` (flow). A web
     * destination holds no secret.
     */
    secrets?: Record<string, string>;
    /**
     * Destination config the package needs to deliver beyond its settings:
     * `loadScript` for a web destination that loads its vendor script only
     * when asked to; `consent` the destination's gate, one walkerOS key its
     * docs page names, or none for a destination that writes to the
     * operator's own systems; `mapping` for a quick start whose vendor needs
     * a mapped event name or identity.
     */
    config?: Pick<DestinationConfig, 'loadScript' | 'consent' | 'mapping'>;
  }

  /** The `$meta` of a package's walkerOS.json, as its build writes it. */
  export interface PackageMeta {
    package: string;
    version: string;
    /** Step type: `source`, `transformer`, `destination` or `store`. */
    type?: string;
    platform?: string[];
    renderer?: string;
    /** Declared exports, export name to description. */
    exports?: Record<string, string>;
    docs?: string;
    source?: string;
  }

  /** A package's quickstart, composed from its `$meta` and minimal example. */
  export interface Quickstart {
    /** The install command. */
    install: string;
    /** TypeScript source that starts a flow with the package. */
    integrated: string;
    /** A complete flow with the package as its only step of its type. */
    flow: Json;
    /**
     * What the conformance kit runs with: the settings (secrets as their
     * placeholders) and the minimal example's config.
     */
    run: {
      settings: Record<string, unknown>;
      config?: MinimalExample['config'];
    };
  }
}
