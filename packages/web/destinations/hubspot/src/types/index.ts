import type {
  Destination as CoreDestination,
  Mapping as WalkerOSMapping,
} from '@walkeros/core';
import type { DestinationWeb } from '@walkeros/web-core';

declare global {
  interface Window {
    _hsq?: Queue<TrackingCommand>;
    _hsp?: Queue<ConsentCommand>;
    disableHubSpotCookieBanner?: boolean;
    disabledHsPopups?: string[];
    /** The landing page, whose campaign HubSpot adds to every page view. */
    __hsInitialUrl?: string;
    /** What HubSpot's script has sent on this page. */
    __hsPixelLog?: SentRequest[];
  }
}

/** An entry of HubSpot's own log, which it does not document. */
export interface SentRequest {
  /** 1 for a page view. */
  k?: number;
  /** The address of the request, with the page's address as `pu`. */
  u?: string;
}

/** An array until HubSpot's script starts, which then takes each push. */
export interface Queue<Command> {
  push(command: Command): unknown;
}

/** The contact, in clear and as text: HubSpot reads the email as its key. */
export interface Person extends Record<string, string> {
  email: string;
}

export interface CustomEvent {
  /** pe<HubID>_<internal name>. */
  name: string;
  properties: Record<string, string>;
}

/** The part of HubSpot's tracker a function in the queue gets. */
export interface Tracker {
  identify(person: Person): void;
  /** A new visitor id without a person. HubSpot documents no name for it. */
  resetVisitorIdentity?(): void;
}

/** The calls of `window._hsq` the destination makes, one with each push. */
export type TrackingCommand =
  | ['setPath', string]
  | ['trackPageView']
  | ['identify', Person]
  | ['trackCustomBehavioralEvent', CustomEvent]
  | ['doNotTrack']
  | ['doNotTrack', { track: true }]
  | ((tracker: Tracker) => void);

/** The calls of `window._hsp`, HubSpot's consent script. */
export type ConsentCommand =
  | [
      'setHubSpotConsent',
      { analytics: boolean; advertisement: boolean; functionality: boolean },
    ]
  | ['addPrivacyConsentListener', () => void];

export interface Settings {
  /** The Hub ID of the account, the number in HubSpot's tracking code. */
  hubId: string;
  /** The data center, like eu1, where the tracking code names one. */
  region?: string;
  /** The brand (business unit), where the tracking code names one. */
  businessUnitId?: string;
  /** Resolves to { email, properties }, read with every event that is sent. */
  identify?: WalkerOSMapping.Value;
}

export type InitSettings = Partial<Settings>;

/** The rule settings of the server destination, so one mapping fits both. */
export interface Mapping {
  /** The internal name in HubSpot, without the prefix pe<HubID>_. */
  eventName?: string;
  /** Resolves to { email, properties }. Wins over settings.identify. */
  identify?: WalkerOSMapping.Value;
  /** Further event properties. They win over the mapped data. */
  properties?: WalkerOSMapping.Value;
}

export interface Env extends DestinationWeb.Env {
  window: {
    _hsq?: Queue<TrackingCommand>;
    _hsp?: Queue<ConsentCommand>;
    disableHubSpotCookieBanner?: boolean;
    disabledHsPopups?: string[];
    __hsInitialUrl?: string;
    __hsPixelLog?: SentRequest[];
    location?: { href: string };
  };
}

export type Types = CoreDestination.Types<Settings, Mapping, Env, InitSettings>;

export type Destination = DestinationWeb.Destination<Types>;
export type Config = DestinationWeb.Config<Types>;
export type Context = CoreDestination.PushContext<Types>;

export type Rule = WalkerOSMapping.Rule<Mapping>;
export type Rules = WalkerOSMapping.Rules<Rule>;
