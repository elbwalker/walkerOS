import type {
  Destination as CoreDestination,
  HashSettings,
  Mapping as WalkerOSMapping,
} from '@walkeros/core';
import type { DestinationWeb } from '@walkeros/web-core';
import type { HashKey } from '../user';

declare global {
  interface Window {
    oaiq?: Oaiq;
  }
}

export type StandardEventName =
  | 'appointment_scheduled'
  | 'checkout_started'
  | 'contents_viewed'
  | 'items_added'
  | 'lead_created'
  | 'order_created'
  | 'page_viewed'
  | 'registration_completed'
  | 'subscription_created'
  | 'trial_started';

export type EventName = StandardEventName | 'custom';

export type DataType =
  | 'contents'
  | 'customer_action'
  | 'plan_enrollment'
  | 'custom';

export interface ContentItem {
  id?: string;
  name?: string;
  content_type?: string;
  quantity?: number;
  /** The price of one unit in the currency's minor unit, else as mapped. */
  amount?: unknown;
  /** An ISO 4217 code, else as mapped. */
  currency?: unknown;
}

export interface EventData {
  type: DataType;
  /** In the currency's minor unit, 2599 for 25.99 EUR, else as mapped. */
  amount?: unknown;
  /** An ISO 4217 code, else as mapped. */
  currency?: unknown;
  contents?: ContentItem[];
  plan_id?: string;
}

export interface EventOptions {
  event_id: string;
  custom_event_name?: string;
}

/** The visitor, as OpenAI's pixel takes them: identifiers hashed, the place clear. */
export interface UserData {
  email_sha256?: string;
  phone_number_sha256?: string;
  external_id_sha256?: string;
  first_name_sha256?: string;
  last_name_sha256?: string;
  country?: string;
  region?: string;
  city?: string;
  postal_code?: string;
}

/** The part of OpenAI's `window.oaiq` the destination calls. */
export interface Oaiq {
  (command: 'init', options: { pixelId: string; user?: UserData }): void;
  (command: 'consent', granted: boolean): void;
  (
    command: 'measureSingle',
    pixelId: string,
    name: EventName,
    data: EventData,
    options: EventOptions,
  ): void;
  /** The calls OpenAI's script replays once it has loaded. */
  q?: unknown[];
}

export interface Settings extends HashSettings<HashKey> {
  /** The Pixel ID of the web data source in OpenAI's Ads Manager. */
  pixelId: string;
}

export type InitSettings = Partial<Settings>;

/** No settings of its own: the rule's `name` is OpenAI's event, every field is `data`. */
export interface Mapping {}

export interface Env extends DestinationWeb.Env {
  window: { oaiq?: Oaiq };
}

export type Types = CoreDestination.Types<Settings, Mapping, Env, InitSettings>;

export type Destination = DestinationWeb.Destination<Types>;
export type Config = DestinationWeb.Config<Types>;
export type Context = CoreDestination.PushContext<Types>;

export type Rule = WalkerOSMapping.Rule<Mapping>;
export type Rules = WalkerOSMapping.Rules<Rule>;
