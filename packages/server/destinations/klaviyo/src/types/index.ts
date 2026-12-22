import type {
  Mapping as WalkerOSMapping,
  Destination as CoreDestination,
} from '@walkeros/core';
import type { DestinationServer } from '@walkeros/server-core';

export interface Settings {
  /** Klaviyo private API key (required). Starts with 'pk_'. */
  apiKey: string;
  /** walkerOS mapping value path to resolve email from each event. */
  email?: string;
  /** walkerOS mapping value path to resolve phone number (E.164) from each event. */
  phoneNumber?: string;
  /** walkerOS mapping value path to resolve external ID from each event. No default. */
  externalId?: string;
  /** Destination-level identify mapping. Resolves to profile attributes for upsert. */
  identify?: WalkerOSMapping.Value;
  /** Currency of revenue events whose rule resolves none (ISO 4217, e.g. 'USD', 'EUR'). */
  currency?: string;
  /**
   * Destination-level dedup key mapping, defaults to the walkerOS event id.
   * Rule-level `mapping.uniqueId` overrides it per event.
   */
  uniqueId?: WalkerOSMapping.Value;
  /** Runtime state -- not user-facing. Mutated by init/push. */
  _eventsApi?: KlaviyoEventsApiMock;
  _profilesApi?: KlaviyoProfilesApiMock;
  _state?: RuntimeState;
}

export interface RuntimeState {
  /** The attributes last upserted per profile, by its identifiers. */
  identities?: Map<string, string>;
}

export type InitSettings = Partial<Settings>;

/**
 * Per-rule mapping settings. Resolved via getMappingValue() in push().
 */
export interface Mapping {
  /** Per-event identify mapping. Resolves to profile attributes for upsert. */
  identify?: WalkerOSMapping.Value;
  /** Revenue value mapping. Resolves to the event's numeric `value` attribute. */
  value?: WalkerOSMapping.Value;
  /** Currency mapping of the value (ISO 4217). Falls back to `settings.currency`. */
  currency?: WalkerOSMapping.Value;
  /**
   * Dedup key mapping. Resolves to Klaviyo's `uniqueId` (`unique_id` on the
   * wire): repeats of the same value for one profile and metric keep only the
   * first event. Omit it and Klaviyo falls back to the event time truncated to
   * the second.
   */
  uniqueId?: WalkerOSMapping.Value;
}

/**
 * Env -- optional SDK override. Production leaves this undefined and the
 * destination creates real API instances. Tests provide mocks via
 * env.eventsApi and env.profilesApi.
 */
export interface Env extends DestinationServer.Env {
  eventsApi?: KlaviyoEventsApiMock;
  profilesApi?: KlaviyoProfilesApiMock;
}

/**
 * Mock-friendly interface for EventsApi.createEvent().
 */
export interface KlaviyoEventsApiMock {
  createEvent: (body: Record<string, unknown>) => Promise<unknown>;
}

/**
 * Mock-friendly interface for ProfilesApi.createOrUpdateProfile().
 */
export interface KlaviyoProfilesApiMock {
  createOrUpdateProfile: (body: Record<string, unknown>) => Promise<unknown>;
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
