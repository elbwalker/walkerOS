import type {
  Mapping as WalkerOSMapping,
  Destination as CoreDestination,
  HashSettings,
} from '@walkeros/core';
import type { DestinationServer, sendServer } from '@walkeros/server-core';
import type { HashKey, UserDataKey } from '../hash';

export interface Settings extends HashSettings<HashKey> {
  accessToken: string;
  pixelId: string;
  url?: string;
  action_source?: ActionSource;
  user_data?: UserDataMap;
  testMode?: boolean;
  /**
   * Client IP, sent as user_data.client_ip_address. Resolves against { ingest, event }.
   * `false` switches it off.
   * @default ['ingest.ip', 'event.user.ip']
   */
  ip?: WalkerOSMapping.Value | false;
  /**
   * Client user agent, sent as user_data.client_user_agent. Resolves against
   * { ingest, event }. `false` switches it off.
   * @default ['ingest.userAgent', 'event.user.userAgent']
   */
  userAgent?: WalkerOSMapping.Value | false;
}

/** Mapping of Snapchat user_data parameters to event values */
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

/**
 * Snapchat Conversions API v3
 * https://businesshelp.snapchat.com/s/article/conversions-api
 */
export type ActionSource = 'WEB' | 'MOBILE_APP' | 'OFFLINE';

export interface RequestBody {
  data: SnapchatEvent[];
}

export interface SnapchatEvent {
  event_name: string;
  event_time: number;
  action_source: ActionSource;
  event_source_url?: string;
  event_id?: string;
  /** App events only; Snap refuses a MOBILE_APP event without it. */
  app_data?: AppData;
  /** The partner the event comes through. */
  integration?: string;
  /** Data processing options, such as ['LDU']. */
  data_processing_options?: string[];
  user_data: UserData;
  custom_data?: CustomData;
}

export interface AppData {
  app_id?: string;
  /** 0 or 1; required for MOBILE_APP */
  advertiser_tracking_enabled?: number;
  extinfo?: string[];
}

// User identity fields: the keys of src/hash.ts are normalized as Snapchat
// documents and SHA-256 hashed; the clear keys are sent as mapped.
export interface UserData {
  /** Email(s), trimmed and lowercased */
  em?: string | string[];
  /** Phone number(s), digits with the country code */
  ph?: string | string[];
  /** First name(s), lowercase without punctuation */
  fn?: string | string[];
  /** Last name(s), lowercase without punctuation */
  ln?: string | string[];
  /** Date(s) of birth, hashed as mapped; Snapchat expects YYYYMMDD */
  db?: string | string[];
  /** Gender(s), hashed as mapped; Snapchat expects m or f */
  ge?: string | string[];
  /** City or cities, lowercase without punctuation or spaces */
  ct?: string | string[];
  /** State(s), lowercase without punctuation or spaces */
  st?: string | string[];
  /** Zip/postal code(s), lowercase without spaces or '-', a ZIP+4 cut to five digits */
  zp?: string | string[];
  /** Country code(s) ISO 3166-1 alpha-2, lowercase */
  country?: string | string[];
  /** External/customer ID, hashed as mapped; Snapchat takes one value */
  external_id?: string;
  /** Snap cookie. Do NOT hash. */
  sc_cookie1?: string;
  /** Client IP address (IPv4 or IPv6). Do NOT hash. */
  client_ip_address?: string;
  /** Client user agent. Do NOT hash. */
  client_user_agent?: string;
  /** Snap click ID. Do NOT hash. */
  sc_click_id?: string;
  /** iOS IDFV. Do NOT hash. */
  idfv?: string;
  /** Mobile advertiser ID (IDFA/AAID). Do NOT hash. */
  madid?: string;
  subscription_id?: string;
  lead_id?: string;
  anon_id?: string;
  download_id?: string;
  partner_id?: string;
}

export interface CustomData {
  value?: number;
  currency?: string;
  contents?: ContentItem[];
  content_ids?: string[];
  num_items?: number;
  price?: number;
  cart_total?: number;
  search_string?: string;
  content_category?: string;
  brand?: string[];
  description?: string;
  /** Pairs with the Pixel's transaction_id to deduplicate a PURCHASE. */
  order_id?: string;
  payment_info_available?: number;
  delivery_category?: string;
  sign_up_method?: string;
  level?: string;
  [key: string]: unknown;
}

export interface ContentItem {
  id?: string;
  quantity?: number;
  item_price?: number;
  brand?: string;
}

export interface ResponseBody {
  status: string;
  request_id?: string;
}

/**
 * Standard Snapchat event names (UPPERCASE).
 * Custom events via CUSTOM_EVENT_1..5 or arbitrary strings.
 */
export type StandardEventName =
  | 'PAGE_VIEW'
  | 'VIEW_CONTENT'
  | 'ADD_CART'
  | 'ADD_TO_WISHLIST'
  | 'START_CHECKOUT'
  | 'ADD_BILLING'
  | 'PURCHASE'
  | 'SIGN_UP'
  | 'SEARCH'
  | 'SAVE'
  | 'SUBSCRIBE'
  | 'COMPLETE_TUTORIAL'
  | 'START_TRIAL'
  | 'AD_CLICK'
  | 'AD_VIEW'
  | 'APP_OPEN'
  | 'LEVEL_COMPLETE'
  | 'INVITE'
  | 'LOGIN'
  | 'SHARE'
  | 'RESERVE'
  | 'ACHIEVEMENT_UNLOCKED'
  | 'SPENT_CREDITS'
  | 'RATE'
  | 'LIST_VIEW'
  | 'CUSTOM_EVENT_1'
  | 'CUSTOM_EVENT_2'
  | 'CUSTOM_EVENT_3'
  | 'CUSTOM_EVENT_4'
  | 'CUSTOM_EVENT_5'
  | (string & {});
