import type {
  Mapping as WalkerOSMapping,
  Destination as CoreDestination,
} from '@walkeros/core';
import type { DestinationServer } from '@walkeros/server-core';
import type { SendEmailRequest, SendPushRequest } from 'customerio-node';

/** An event as the Track API takes it; `type: 'page'` marks a page view. */
export interface CustomerIoEvent {
  name: string;
  type?: 'page';
  /** A ULID. Customer.io drops an event whose id it already received. */
  id?: string;
  data?: Record<string, unknown>;
  /** Unix time in seconds. */
  timestamp?: number;
}

/**
 * Mock-friendly interface for the TrackClient methods the
 * destination actually calls. Tests provide this via env.trackClient
 * instead of the real SDK.
 */
export interface CustomerIoTrackClientMock {
  identify(
    customerId: string | number,
    attributes: Record<string, unknown>,
  ): Promise<unknown>;
  track(
    customerId: string | number,
    eventData: CustomerIoEvent,
  ): Promise<unknown>;
  trackAnonymous(
    anonymousId: string | number,
    eventData: CustomerIoEvent,
  ): Promise<unknown>;
  destroy(customerId: string | number): Promise<unknown>;
  suppress(customerId: string | number): Promise<unknown>;
  unsuppress(customerId: string | number): Promise<unknown>;
  addDevice(
    customerId: string | number,
    deviceId: string | number,
    platform: string,
    data?: Record<string, unknown>,
  ): Promise<unknown>;
  deleteDevice(
    customerId: string | number,
    deviceId: string | number,
  ): Promise<unknown>;
  mergeCustomers(
    primaryType: string,
    primaryId: string | number,
    secondaryType: string,
    secondaryId: string | number,
  ): Promise<unknown>;
}

/**
 * Mock-friendly interface for the APIClient methods the
 * destination actually calls. Tests provide this via env.apiClient
 * instead of the real SDK, which takes only its own request classes.
 */
export interface CustomerIoApiClientMock {
  sendEmail(request: SendEmailRequest): Promise<unknown>;
  sendPush(request: SendPushRequest): Promise<unknown>;
}

export interface Settings {
  /** Customer.io Site ID (required for Track API). */
  siteId: string;
  /** Customer.io API Key (required for Track API). */
  apiKey: string;
  /** App API Key for transactional messaging (optional). */
  appApiKey?: string;
  /** Region: 'us' or 'eu'. Default: 'us'. */
  region?: 'us' | 'eu';
  /** HTTP request timeout in ms. Default: 10000. */
  timeout?: number;
  /** walkerOS mapping value path to resolve customerId from each event. */
  customerId?: string;
  /**
   * walkerOS mapping value to resolve anonymousId from each event.
   * Default: ['user.device', 'user.session'].
   */
  anonymousId?: WalkerOSMapping.Value;
  /** Destination-level identify mapping (fires identify() on first push / change). */
  identify?: WalkerOSMapping.Value;
  /** Runtime state -- not user-facing. */
  _trackClient?: CustomerIoTrackClientMock;
  _apiClient?: CustomerIoApiClientMock;
  _state?: RuntimeState;
}

export interface RuntimeState {
  /** The last identify of each person, by customerId, oldest first. */
  identities?: Map<
    string | number,
    { anonymousId?: string | number; attributesHash: string }
  >;
}

export type InitSettings = Partial<Settings>;

/**
 * Per-rule mapping settings. Controls which Customer.io methods are called
 * beyond the default track(). Resolved via getMappingValue() in push().
 */
export interface Mapping {
  /** Per-event identify attributes. Resolves to { email?, first_name?, ... }. */
  identify?: WalkerOSMapping.Value;
  /** Track a page event. Resolves to { url, ... }: the url is its name, the rest its data. */
  page?: WalkerOSMapping.Value;
  /** Fire destroy(). Boolean true triggers deletion. Needs silent: true and no identify, page or addDevice on the rule. */
  destroy?: boolean;
  /** Fire suppress(). Boolean true triggers suppression. Needs what destroy needs. */
  suppress?: boolean;
  /** Fire unsuppress(). Boolean true triggers unsuppression. */
  unsuppress?: boolean;
  /** Fire addDevice(). Resolves to { deviceId, platform, data? }. */
  addDevice?: WalkerOSMapping.Value;
  /** Fire deleteDevice(). Resolves to { deviceId }. */
  deleteDevice?: WalkerOSMapping.Value;
  /** Fire mergeCustomers(). Resolves to { primaryType, primaryId, secondaryType, secondaryId }. */
  merge?: WalkerOSMapping.Value;
  /**
   * Fire sendEmail(). Resolves to { to, identifiers, transactional_message_id, message_data? },
   * or with body, subject and from instead of transactional_message_id.
   */
  sendEmail?: WalkerOSMapping.Value;
  /** Fire sendPush(). Resolves to { identifiers, transactional_message_id, message_data? }. */
  sendPush?: WalkerOSMapping.Value;
}

/**
 * Env -- optional SDK override. Production leaves this undefined and the
 * destination creates real TrackClient/APIClient instances. Tests provide
 * mocks via env.trackClient and env.apiClient.
 */
export interface Env extends DestinationServer.Env {
  trackClient?: CustomerIoTrackClientMock;
  apiClient?: CustomerIoApiClientMock;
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
