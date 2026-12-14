import type {
  Mapping as WalkerOSMapping,
  Destination as CoreDestination,
} from '@walkeros/core';
import type { DestinationWeb } from '@walkeros/web-core';

declare global {
  interface Window {
    a7s?: A7s & { q?: IArguments[] };
  }
}

export type A7sScalar = string | number | boolean;
export type A7sEventProps = Record<string, A7sScalar>;

export interface A7sRevenuePayload {
  amount: number;
  currency: string;
  orderId?: string;
}

export type A7s = (
  event: string,
  payload?: A7sEventProps | A7sRevenuePayload,
) => void;

export type UrlPrivacy = 'standard' | 'strict';
export type ReferrerPolicy = 'origin' | 'none';

export interface Settings {
  siteKey?: string;
  scriptUrl?: string;
  urlPrivacy?: UrlPrivacy;
  api?: string;
  cookieless?: boolean;
  referrer?: ReferrerPolicy;
  utmAllowlist?: string;
  maskPaths?: string;
  beforeSend?: string;
  debug?: boolean;
}

export type InitSettings = Partial<Settings>;

export interface Mapping {}

export interface Env extends DestinationWeb.Env {
  window: {
    // Optional: the SDK global may be absent until `init` installs the stub.
    a7s?: A7s & { q?: IArguments[] };
  };
}

export type Types = CoreDestination.Types<Settings, Mapping, Env, InitSettings>;

export type Destination = DestinationWeb.Destination<Types>;
export type Config = DestinationWeb.Config<Types>;

export interface A7sDestination extends Destination {
  env?: Env;
}

export type Rule = WalkerOSMapping.Rule<Mapping>;
export type Rules = WalkerOSMapping.Rules<Rule>;
