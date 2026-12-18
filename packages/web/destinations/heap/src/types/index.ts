import type {
  Mapping as WalkerOSMapping,
  Destination as CoreDestination,
} from '@walkeros/core';
import type { DestinationWeb } from '@walkeros/web-core';

/** Options accepted by heap.load() as the second argument. */
export interface HeapConfig {
  disableTextCapture?: boolean;
  secureCookie?: boolean;
  compressCookies?: boolean;
  clearEventPropertiesOnNewUser?: boolean;
  trackingServer?: string;
  eventPropertiesStorageMedium?: string;
  metadataStorageMedium?: string;
  [key: string]: unknown;
}

/**
 * Heap SDK surface — the subset of window.heap methods this destination uses:
 * the loaded SDK or the snippet's array of stubs. Values go as mapped.
 */
export interface HeapSDK {
  load?: (appId: string, config?: HeapConfig) => void;
  track: (event: string, properties?: Record<string, unknown>) => void;
  identify: (identity: unknown) => void;
  resetIdentity: () => void;
  addUserProperties: (properties: Record<string, unknown>) => void;
  addEventProperties: (properties: Record<string, unknown>) => void;
  clearEventProperties: () => void;
  /** Only in heap.js 5's snippet; heap.js 5 itself defines none. */
  startTracking?: () => void;
  /** heap.js 5's switch; not in the classic SDK that loadScript loads. */
  stopTracking?: () => void;
  /** The classic SDK's documented tracking switch. */
  loaded?: boolean;
  appid?: string;
  /** heap.js 5's snippet names its environment here before Heap loads. */
  envId?: string;
  config?: HeapConfig;
}

/**
 * What `window.heap` holds before the classic SDK loads: the app id and
 * config it reads, no methods (it replays no object stub).
 */
export interface HeapLoader {
  appid: string;
  envId?: string;
  config: HeapConfig;
}

/**
 * Settings (destination-level).
 *
 * appId is required (Heap Project Settings → App ID).
 * identify/userProperties resolve every push to keep identity sticky.
 */
export interface Settings {
  /** Heap App ID (required). Find it in Project > Settings > App ID. */
  appId: string;
  /** Disable Heap auto text capture. Default: true. */
  disableTextCapture?: boolean;
  /** SSL-only cookies. */
  secureCookie?: boolean;
  /** Destination-level identity mapping. Resolves to a string for heap.identify(). */
  identify?: WalkerOSMapping.Value;
  /** Destination-level user properties mapping. Resolves to object for heap.addUserProperties(). */
  userProperties?: WalkerOSMapping.Value;
  /** Additional heap.load() config passthrough. */
  heapConfig?: HeapConfig;
}

export type InitSettings = Partial<Settings>;

/**
 * Mapping (rule.settings) — per-event overrides.
 *
 * reset                — truthy triggers heap.resetIdentity() and heap.clearEventProperties()
 * identify             — resolves to string for heap.identify()
 * userProperties       — resolves to object for heap.addUserProperties(), when changed
 * clearEventProperties — truthy triggers heap.clearEventProperties()
 * eventProperties      — resolves to object for heap.addEventProperties() (persistent)
 */
export interface Mapping {
  identify?: WalkerOSMapping.Value;
  reset?: boolean | WalkerOSMapping.Value;
  userProperties?: WalkerOSMapping.Value;
  eventProperties?: WalkerOSMapping.Value;
  clearEventProperties?: boolean | WalkerOSMapping.Value;
}

/**
 * Env — optional override for the Heap SDK. Production leaves this
 * undefined and the destination creates the snippet's command queue on
 * window.heap. Tests provide a mock via env.window.heap = { ... }.
 */
export interface Env extends DestinationWeb.Env {
  window: {
    heap: HeapSDK;
  };
}

declare global {
  interface Window {
    heap?: HeapSDK | HeapLoader;
  }
}

export type Types = CoreDestination.Types<Settings, Mapping, Env, InitSettings>;

export type Destination = DestinationWeb.Destination<Types>;
export type Config = DestinationWeb.Config<Types>;

export type Rule = WalkerOSMapping.Rule<Mapping>;
export type Rules = WalkerOSMapping.Rules<Rule>;
