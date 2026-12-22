import type {
  Mapping as WalkerOSMapping,
  Destination as CoreDestination,
  HashSettings,
} from '@walkeros/core';
import type { DestinationServer, sendServer } from '@walkeros/server-core';
import type { HashKey, UserDataKey } from '../hash';

export interface Settings extends HashSettings<HashKey> {
  /** Criteo Partner ID (numeric string, provided by Criteo) */
  partnerId: string;
  /** Caller ID for user mapping (provided by Criteo) */
  callerId: string;
  /**
   * Site type sent for every visitor: `d` (desktop), `m` (mobile web), `t`
   * (tablet). Default: read from each visitor's user agent.
   */
  siteType?: SiteType;
  /** API endpoint override (default: https://widget.criteo.com/m/event?version=s2s_v0) */
  url?: string;
  /** Mapping for identity fields (mapped_user_id, email, retailer_visitor_id) */
  user_data?: UserDataMap;
  /**
   * Client IP, sent as ip. Resolves against { ingest, event }.
   * `false` switches it off.
   * @default ['ingest.ip', 'event.user.ip']
   */
  ip?: WalkerOSMapping.Value | false;
  /**
   * Client user agent, sent as user_agent. Resolves against
   * { ingest, event }. `false` switches it off.
   * @default ['ingest.userAgent', 'event.user.userAgent']
   */
  userAgent?: WalkerOSMapping.Value | false;
}

/** Mapping of Criteo identity fields to event values */
export type UserDataMap = Partial<Record<UserDataKey, WalkerOSMapping.Value>>;

export type InitSettings = Partial<Settings>;

export interface Mapping {}

export interface Env extends DestinationServer.Env {
  sendServer?: typeof sendServer;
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

/** Site type: desktop / mobile web / tablet */
export type SiteType = 'd' | 'm' | 't';

/**
 * Criteo Events API (S2S v0)
 * https://guides.criteotilt.com/onetag/s2s/
 */
export interface CriteoRequestBody {
  /** Integration version identifier (e.g. `walkeros_criteo_1.0.0`) */
  version: string;
  site_type?: SiteType;
  /** Criteo Partner ID */
  account: string;
  id: CriteoIdentity;
  /** The email next to a GUM ID, one entry per digest */
  alternate_ids?: CriteoAlternateId[];
  ip?: string;
  full_url?: string;
  previous_url?: string;
  user_agent?: string;
  retailer_visitor_id?: string;
  events: CriteoEvent[];
}

export interface CriteoIdentity {
  /** GUM ID, the user ID Criteo's GUM call returns; never the site's own */
  mapped_user_id?: string;
  /** Caller ID (provided by Criteo) */
  mapping_key: string;
  /** Only without a GUM ID, else the email goes in alternate_ids */
  email?: CriteoEmailHashes;
}

export interface CriteoAlternateId {
  type: 'email';
  hash_method: keyof CriteoEmailHashes;
  value: string;
}

export interface CriteoEmailHashes {
  md5?: string;
  sha256?: string;
  sha256_md5?: string;
}

export interface CriteoEvent {
  event: CriteoEventName;
  /** ISO 8601 timestamp */
  timestamp?: string;
  /** Order ID of a trackTransaction */
  id?: string;
  /**
   * A product ID (viewItem), up to three of them (viewList), or the cart's
   * or order's products
   */
  item?: string | string[] | CriteoItem[];
  /** ISO 4217 code */
  currency?: string;
  /** 1 to attribute the sale to Criteo, 0 not to */
  dd?: number;
  /** Category of a listing page */
  category?: string;
  /** Searched keyword of a listing page */
  keywords?: string;
  store_id?: string | string[];
  /** `store` for click and collect */
  delivery?: string;
  /** 19 for an offline sale */
  user_segment?: number;
  /** viewSearch: the searched dates, adults, children, infants and rooms */
  checkin_date?: string;
  checkout_date?: string;
  nbra?: number;
  nbrc?: number;
  nbri?: number;
  nbrr?: number;
}

export interface CriteoItem {
  id: string;
  price?: number;
  quantity?: number;
}

/**
 * Standard Criteo Events API event names.
 * Custom event names are also accepted as plain strings.
 */
export type CriteoEventName =
  | 'viewHome'
  | 'viewPage'
  | 'viewItem'
  | 'viewList'
  | 'addToCart'
  | 'viewBasket'
  | 'beginCheckout'
  | 'trackTransaction'
  | 'addPaymentInfo'
  | 'login'
  | (string & {});
