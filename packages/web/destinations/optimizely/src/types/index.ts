import type {
  Mapping as WalkerOSMapping,
  Destination as CoreDestination,
} from '@walkeros/core';
import type { DestinationWeb } from '@walkeros/web-core';

/**
 * Destination-level settings.
 */
export interface Settings {
  /** Optimizely Feature Experimentation SDK key. Required. */
  sdkKey: string;
  /** walkerOS mapping value to resolve userId for experiment bucketing. Required. */
  userId: WalkerOSMapping.Value;
  /** User attributes for audience targeting, passed when the user context is created (first event, or a userId that differs from the previous event's); a changed value is set on the existing context, one that stops resolving starts a new context without it. */
  attributes?: WalkerOSMapping.Value;
  /** Polling interval for datafile updates in ms. Default: 60000. */
  updateInterval?: number;
  /** Auto-update datafile via polling. Default: true. */
  autoUpdate?: boolean;
  /** Batch event processor: events per batch. Default: 10. */
  batchSize?: number;
  /** Batch event processor: flush interval in ms. Default: 1000. */
  flushInterval?: number;
  /** Where the SDK keeps events until they are sent: 'localStorage' (the SDK default, resent on later page loads) or 'memory' (gone with the page). */
  eventStore?: 'localStorage' | 'memory';
  /** Runtime state -- not user-facing. Mutated by init/push. */
  _state?: RuntimeState;
}

export interface RuntimeState {
  /** The Optimizely client instance (typed as OptimizelyClient). */
  client?: OptimizelyClient;
  /** Cached user context. Recreated when userId changes or an attribute stops resolving. */
  userContext?: OptimizelyUserContext;
  /** Last resolved userId to detect identity changes. */
  lastUserId?: string;
  /** The destination-level attributes the user context last received. */
  lastAttributes?: Record<string, unknown>;
}

export type InitSettings = Partial<Settings>;

/**
 * Per-rule mapping settings.
 */
export interface Mapping {
  /** The Optimizely event key; wins over the rule's name and event.name. */
  eventKey?: string;
  /** Revenue mapping. Resolves to integer (cents). Passed as eventTags.revenue. */
  revenue?: WalkerOSMapping.Value;
  /** Numeric value mapping. Resolves to float. Passed as eventTags.value. */
  value?: WalkerOSMapping.Value;
  /** Additional event tags. Resolves to Record<string, unknown>. */
  eventTags?: WalkerOSMapping.Value;
  /** Per-event user attributes override. Merged onto user context for this event. */
  attributes?: WalkerOSMapping.Value;
}

/**
 * OptimizelyClient -- the subset of the Optimizely SDK client the destination
 * actually uses. Tests provide a mock via env.optimizely.
 */
export interface OptimizelyClient {
  onReady: () => Promise<{ success: boolean }>;
  createUserContext: (
    userId: string,
    attributes?: Record<string, unknown>,
  ) => OptimizelyUserContext | null;
  close: () => void;
}

/**
 * OptimizelyUserContext -- user context methods the destination calls.
 */
export interface OptimizelyUserContext {
  trackEvent: (eventKey: string, eventTags?: Record<string, unknown>) => void;
  setAttribute: (key: string, value: unknown) => void;
}

/** Sends one batch of events; resolves with the answer's status code. */
export interface OptimizelyEventDispatcher {
  dispatchEvent: (request: unknown) => Promise<{ statusCode?: number }>;
}

/** A synchronous key-value store the batch processor keeps events in. */
export interface OptimizelyEventStore {
  operation: 'sync';
  set: (key: string, value: string) => void;
  get: (key: string) => string | undefined;
  remove: (key: string) => void;
  getKeys: () => string[];
}

export interface OptimizelyBatchOptions {
  batchSize: number;
  flushInterval: number;
  eventDispatcher: OptimizelyEventDispatcher;
  /** Sends what is queued when the page unloads. */
  closingEventDispatcher: OptimizelyEventDispatcher;
  eventStore?: OptimizelyEventStore;
}

/** Receives the SDK's log lines: level 0 debug, 1 info, 2 warn, 3 error. */
export interface OptimizelyLogHandler {
  log: (level: number, message: string) => void;
}

export interface OptimizelyErrorHandler {
  handleError: (error: Error) => void;
}

export interface OptimizelyInstanceConfig {
  projectConfigManager: unknown;
  eventProcessor: unknown;
  logger: unknown;
  errorNotifier: unknown;
}

/**
 * OptimizelySDK -- factory functions the destination imports from the SDK.
 * Tests provide this via env.optimizely to avoid importing the real SDK.
 */
export interface OptimizelySDK {
  createInstance: (config: OptimizelyInstanceConfig) => OptimizelyClient;
  createPollingProjectConfigManager: (
    config: Record<string, unknown>,
  ) => unknown;
  createBatchEventProcessor: (options: OptimizelyBatchOptions) => unknown;
  /** The SDK's default dispatcher (fetch). */
  eventDispatcher: OptimizelyEventDispatcher;
  /** The sendBeacon dispatcher, where the browser has sendBeacon. */
  getSendBeaconEventDispatcher: () => OptimizelyEventDispatcher | undefined;
  createLogger: (config: {
    level: unknown;
    logHandler: OptimizelyLogHandler;
  }) => unknown;
  createErrorNotifier: (handler: OptimizelyErrorHandler) => unknown;
  /** The level preset for warnings and errors. */
  WARN: unknown;
}

/**
 * Env -- optional SDK override. Production leaves env.optimizely undefined
 * and the destination falls back to the real @optimizely/optimizely-sdk
 * import. Tests provide a mock via env.optimizely.
 */
export interface Env extends DestinationWeb.Env {
  optimizely?: OptimizelySDK;
}

export type Types = CoreDestination.Types<Settings, Mapping, Env, InitSettings>;

export type Destination = DestinationWeb.Destination<Types>;
export type Config = DestinationWeb.Config<Types>;

export type Rule = WalkerOSMapping.Rule<Mapping>;
export type Rules = WalkerOSMapping.Rules<Rule>;
