import type {
  Mapping as WalkerOSMapping,
  Destination as CoreDestination,
} from '@walkeros/core';
import type { ConsentMapping } from '@walkeros/transformer-ga4';
import type { DestinationServer, sendServer } from '@walkeros/server-core';

export interface Settings {
  /** GA4 measurement id of the web data stream (G-...) */
  measurementId: string;
  /** Measurement Protocol API secret of that stream */
  apiSecret: string;
  /**
   * Collection region: `eu` sends to Google's EU endpoint, `global` to its
   * global one.
   * @default 'eu'
   */
  region?: 'eu' | 'global';
  /**
   * walkerOS consent keys mapped to the ad signals: true or unset for the
   * default map (marketing to both), an object for your own, false for none.
   */
  como?: boolean | ConsentMapping;
  /**
   * Send to Google's validation server, which answers with the problems it
   * finds and records nothing.
   */
  validateOnly?: boolean;
}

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

// GA4 Measurement Protocol types

export type ConsentValue = 'GRANTED' | 'DENIED';

export interface MeasurementEvent {
  name: string;
  params: Record<string, unknown>;
}

export interface RequestBody {
  client_id: unknown;
  user_id?: unknown;
  timestamp_micros: number;
  consent?: {
    ad_user_data?: ConsentValue;
    ad_personalization?: ConsentValue;
  };
  events: MeasurementEvent[];
  validation_behavior?: 'ENFORCE_RECOMMENDATIONS';
}
