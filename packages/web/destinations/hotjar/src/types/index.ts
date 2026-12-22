import type {
  Mapping as WalkerOSMapping,
  Destination as CoreDestination,
} from '@walkeros/core';
import type { DestinationWeb } from '@walkeros/web-core';

/** The `window.hj` queue: the stub until Hotjar's script takes it over. */
export type HotjarQueue = ((...args: unknown[]) => unknown) & { q?: unknown[] };

declare global {
  interface Window {
    hj?: HotjarQueue;
    /** What Hotjar's script reads on load: the site, snippet version, debug. */
    _hjSettings?: { hjid: number; hjsv: number; hjdebug: boolean };
  }
}

/**
 * Settings (destination-level).
 *
 * siteId is the numeric Hotjar site ID from the dashboard.
 * identify resolves to { userId, ...attributes } for Hotjar.identify().
 */
export interface Settings {
  siteId: number;
  hotjarVersion?: number;
  debug?: boolean;
  nonce?: string;
  identify?: WalkerOSMapping.Value;
}

export type InitSettings = Partial<Settings>;

/**
 * Mapping (rule.settings) -- per-event overrides.
 *
 * identify    -- mapping value resolving to { userId, ...attributes }
 * stateChange -- mapping value resolving to a path string for SPA route changes
 */
export interface Mapping {
  identify?: WalkerOSMapping.Value;
  stateChange?: WalkerOSMapping.Value;
}

/**
 * Hotjar SDK surface -- the calls this destination makes, each answering
 * false when Hotjar refused it, so tests can mock each method individually.
 * Values go to Hotjar as mapped.
 */
export interface HotjarSDK {
  init: (
    hotjarId: number,
    hotjarVersion: number,
    opts?: { debug?: boolean; nonce?: string },
  ) => boolean;
  event: (actionName: string) => boolean;
  identify: (userId: unknown, userInfo: Record<string, unknown>) => boolean;
  stateChange: (relativePath: string) => boolean;
  isReady: () => boolean;
}

/**
 * Env -- optional override for the vendor SDK. Production leaves this
 * undefined and the destination drives Hotjar's tracking code on the page.
 * Tests provide a mock via env.hotjar = { ... }.
 */
export interface Env extends DestinationWeb.Env {
  hotjar?: HotjarSDK;
}

export type Types = CoreDestination.Types<Settings, Mapping, Env, InitSettings>;

export type Destination = DestinationWeb.Destination<Types>;
export type Config = DestinationWeb.Config<Types>;

export type Rule = WalkerOSMapping.Rule<Mapping>;
export type Rules = WalkerOSMapping.Rules<Rule>;
