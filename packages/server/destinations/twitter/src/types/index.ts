import type {
  Mapping as WalkerOSMapping,
  Destination as CoreDestination,
  HashSettings,
} from '@walkeros/core';
import type { DestinationServer, sendServer } from '@walkeros/server-core';
import type OAuth from 'oauth-1.0a';
import type { HashKey, UserDataKey } from '../hash';

export interface Settings extends HashSettings<HashKey> {
  pixelId: string;
  eventId: string;
  consumerKey: string;
  consumerSecret: string;
  accessToken: string;
  accessTokenSecret: string;
  apiVersion?: string;
  url?: string;
  user_data?: UserDataMap;
  /**
   * Client IP, sent as the ip_address identifier. Resolves against { ingest, event }.
   * `false` switches it off.
   * @default ['ingest.ip', 'event.user.ip']
   */
  ip?: WalkerOSMapping.Value | false;
  /**
   * Client user agent, sent as the user_agent identifier. Resolves against
   * { ingest, event }. `false` switches it off.
   * @default ['ingest.userAgent', 'event.user.userAgent']
   */
  userAgent?: WalkerOSMapping.Value | false;
}

/** Mapping of X identifiers to event values */
export type UserDataMap = Partial<Record<UserDataKey, WalkerOSMapping.Value>>;

export type InitSettings = Partial<Settings>;

/** Each setting wins over the conversion field of that name in mapped data. */
export interface Mapping {
  eventId?: WalkerOSMapping.Value;
  value?: WalkerOSMapping.Value;
  /** Sent as price_currency. */
  currency?: WalkerOSMapping.Value;
  number_items?: WalkerOSMapping.Value;
  description?: WalkerOSMapping.Value;
}

export interface Env extends DestinationServer.Env {
  sendServer?: typeof sendServer;
  /** Pins the OAuth nonce and time, so a simulated request is reproducible. */
  oauth?: Partial<Pick<OAuth, 'getNonce' | 'getTimeStamp'>>;
}

export type Types = CoreDestination.Types<Settings, Mapping, Env, InitSettings>;

export interface Destination extends DestinationServer.Destination<Types> {
  init: DestinationServer.InitFn<Types>;
}

export type Config = {
  settings: Settings;
} & DestinationServer.Config<Types>;

export type InitFn = DestinationServer.InitFn<Types>;
export type PushFn = DestinationServer.PushFn<Types>;

export type PartialConfig = DestinationServer.PartialConfig<Types>;

export type PushEvents = DestinationServer.PushEvents<Mapping>;

export type Rule = WalkerOSMapping.Rule<Mapping>;
export type Rules = WalkerOSMapping.Rules<Rule>;

// X (Twitter) Conversions API types

/**
 * User identifier -- each is a single-key object.
 * X requires at least one primary identifier (twclid, hashed_email, hashed_phone_number).
 * ip_address and user_agent are secondary identifiers.
 */
export type Identifier =
  | { twclid: string }
  | { hashed_email: string }
  | { hashed_phone_number: string }
  | { ip_address: string }
  | { user_agent: string };

/** Product/content detail within a conversion */
export interface Content {
  content_id?: string;
  content_name?: string;
  content_type?: string;
  content_price?: number;
  num_items?: number;
  content_group_id?: string;
}

/** A single conversion event in the payload */
export interface ConversionEvent {
  conversion_time: string;
  event_id: string;
  identifiers: Identifier[];
  conversion_id?: string;
  value?: string;
  /** Currency of value, an uppercase ISO 4217 code */
  price_currency?: string;
  number_items?: number;
  description?: string;
  contents?: Content[];
  /** URL of the page the conversion happened on */
  event_source_url?: string;
}

/** Top-level request body for X Conversions API */
export interface ConversionsRequest {
  conversions: ConversionEvent[];
}
