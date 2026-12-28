import type {
  Destination as CoreDestination,
  Mapping as WalkerOSMapping,
} from '@walkeros/core';
import type { DestinationWeb } from '@walkeros/web-core';

declare global {
  interface Window {
    rdt?: Rdt;
  }
}

/** An item of an order, as Reddit's script takes it. */
export interface Product {
  id?: unknown;
  name?: unknown;
  category?: unknown;
  quantity?: unknown;
  itemPrice?: unknown;
}

/** What `rdt('track', ...)` takes beside the event, each value as mapped. */
export interface EventData {
  /** Reddit counts the same event type and id once, also from a server. */
  conversionId?: unknown;
  /** The amount with its decimals. */
  value?: unknown;
  /** An ISO 4217 code. */
  currency?: unknown;
  itemCount?: unknown;
  products?: Product[];
  /** The name of an event of type `Custom`. */
  customEventName?: string;
  /** Trimmed: Reddit's script refuses an email with a space at its edge. */
  email?: string;
  /** In E.164: Reddit's script hashes it without adding a plus. */
  phoneNumber?: string;
  externalId?: string;
}

/** The account's settings, which Reddit writes into its script. */
export interface ServerConfig {
  pixelId?: string;
  /** What goes along about the page, like its title. */
  esc?: unknown;
}

/** The part of Reddit's `window.rdt` the destination uses. */
export interface Rdt {
  /** Makes this pixel the one that gets every later event of the page. */
  (command: 'init', pixelId: string): void;
  (command: 'track', event: string, data: EventData): void;
  (command: 'disableFirstPartyCookies' | 'enableFirstPartyCookies'): void;
  /** Takes the calls once Reddit's script runs. */
  sendEvent?: (...call: unknown[]) => void;
  /** The calls Reddit's script replays when it runs. */
  callQueue?: ArrayLike<unknown>[];
  /** The pixel of the last `init` Reddit's script has run. */
  pixelId?: string;
}

/** The visitor's keys Reddit takes as SHA-256 digests. */
export type Hashed = 'email' | 'external_id' | 'phone_number';

export interface Settings {
  /** The Pixel ID in Reddit's Events Manager, like a2_abcdef123456. */
  pixelId: string;
  /** Keys whose mapped value is a SHA-256 digest already, sent as mapped. */
  doNotHash?: Hashed[];
}

export type InitSettings = Partial<Settings>;

/** The event type is the rule's `name`, its fields are the rule's `data`. */
export interface Mapping {}

export interface Env extends DestinationWeb.Env {
  window: { rdt?: Rdt };
}

export type Types = CoreDestination.Types<Settings, Mapping, Env, InitSettings>;

export type Destination = DestinationWeb.Destination<Types>;
export type Config = DestinationWeb.Config<Types>;
export type Context = CoreDestination.PushContext<Types>;

export type Rule = WalkerOSMapping.Rule<Mapping>;
export type Rules = WalkerOSMapping.Rules<Rule>;
