import type {
  Destination as CoreDestination,
  Mapping as WalkerOSMapping,
} from '@walkeros/core';
import type { DestinationWeb } from '@walkeros/web-core';

declare global {
  interface Window {
    twq?: Twq;
    twttr?: { conversion?: unknown };
  }
}

/** What X's script does by itself unless it is told not to. */
export type Automatic =
  | 'autoConfig'
  | 'autoAdvancedMatching'
  | 'dataLayerTracking'
  | 'autoDwellTracking';

/** The parameters X documents for an event, each as mapped, and the visitor. */
export interface EventParameters {
  value?: unknown;
  /** An ISO 4217 code. */
  currency?: unknown;
  /** X counts the same Event ID and conversion id once, also from a server. */
  conversion_id?: unknown;
  contents?: unknown;
  description?: unknown;
  search_string?: unknown;
  status?: unknown;
  twclid?: unknown;
  twsid?: unknown;
  /** Trimmed and in lower case: X's script hashes it as given. */
  email_address?: string;
  /** In E.164: X's script hashes it as given. */
  phone_number?: string;
}

/** The part of X's `window.twq` the destination calls. */
export interface Twq {
  /** Starts the pixel and counts a page view. */
  (command: 'config', pixelId: string): void;
  (command: 'event', eventId: string, parameters: EventParameters): void;
  /** The text `false`: X's script ignores the boolean. */
  (command: 'set', feature: Automatic, value: 'false', pixelId: string): void;
  /** Takes the calls once X's script runs. */
  exe?: (...call: unknown[]) => void;
  /** The calls X's script replays when it loads. */
  queue?: unknown[];
}

/** The visitor's keys X takes as SHA-256 digests. */
export type Hashed = 'email' | 'phone';

export interface Settings {
  /** The Pixel ID in X's Events Manager, the middle part of its Event IDs. */
  pixelId: string;
  /** Keys whose mapped value is a SHA-256 digest already, sent as mapped. */
  doNotHash?: Hashed[];
}

export type InitSettings = Partial<Settings>;

/**
 * The conversion a rule stands for, under the names the server destination
 * uses. Each setting wins over the mapped data of that name.
 */
export interface Mapping {
  /** Resolves to X's Event ID, like tw-o8z6j-o8z21. */
  eventId?: WalkerOSMapping.Value;
  value?: WalkerOSMapping.Value;
  currency?: WalkerOSMapping.Value;
  description?: WalkerOSMapping.Value;
}

export interface Env extends DestinationWeb.Env {
  window: {
    twq?: Twq;
    twttr?: { conversion?: unknown };
    location?: { href: string };
  };
}

export type Types = CoreDestination.Types<Settings, Mapping, Env, InitSettings>;

export type Destination = DestinationWeb.Destination<Types>;
export type Config = DestinationWeb.Config<Types>;
export type Context = CoreDestination.PushContext<Types>;

export type Rule = WalkerOSMapping.Rule<Mapping>;
export type Rules = WalkerOSMapping.Rules<Rule>;
