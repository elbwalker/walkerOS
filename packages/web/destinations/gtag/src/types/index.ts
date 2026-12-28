import type {
  Mapping as WalkerOSMapping,
  Destination as CoreDestination,
} from '@walkeros/core';
import type { DestinationWeb } from '@walkeros/web-core';
import type { ConsentMapping } from '@walkeros/transformer-ga4';

// Extend Window interface with specific dataLayer typing
export interface WindowWithDataLayer extends Window {
  dataLayer: unknown[];
  gtag?: Gtag.Gtag;
  [key: string]: unknown; // For custom dataLayer names and other properties
}

declare global {
  interface Window {
    gtag?: Gtag.Gtag;
    [key: string]: unknown; // For custom dataLayer names and other properties
  }
}

// Gtag-specific environment interface
export interface Env extends DestinationWeb.Env {
  window: {
    // Optional: the SDK global is absent until `initializeGtag` installs it.
    gtag?: Gtag.Gtag;
    dataLayer: unknown[];
  };
}

// Consent mode configuration
export type ConsentMode =
  | false // Disable consent mode
  | true // Use default mapping
  | ConsentMapping; // Custom mapping

export type { ConsentMapping };

// Type bundle
export type Types = CoreDestination.Types<Settings, Mapping, Env, InitSettings>;

export type Destination = DestinationWeb.Destination<Types>;
export type Config = DestinationWeb.Config<Types>;

// Base settings interface with data field
export interface BaseSettings {
  data?: WalkerOSMapping.Value | WalkerOSMapping.Values;
}

// Unified settings for all Google tools
export interface Settings {
  // Consent mode configuration
  como?: ConsentMode;
  // Advanced consent mode (non-EU): emit the denied default at page load and
  // add `wait_for_update`. `true` => wait_for_update: 500; a number sets the ms.
  // Leave unset for basic mode (the EU-safe default).
  como_advanced?: boolean | number;
  // Sent as gtag('set', ...) before any tool's config, as Google requires
  ads_data_redaction?: boolean;
  url_passthrough?: boolean;
  // GA4 settings
  ga4?: GA4Settings;
  // Google Ads settings
  ads?: AdsSettings;
  // Floodlight settings
  floodlight?: FloodlightSettings;
  // GTM settings
  gtm?: GTMSettings;
}

// InitSettings: user input (all optional)
export type InitSettings = Partial<Settings>;

// GA4-specific settings
export interface GA4Settings extends BaseSettings {
  measurementId: string;
  debug?: boolean;
  /**
   * Set to `false` when an external tag manager already configures this
   * measurement ID. walkerOS then skips the gtag bootstrap (`js`, `config`
   * and the script load) and only sends events, routed via `send_to`.
   * Use this to keep the container's earlier config authoritative.
   * @default true
   */
  init?: boolean;
  pageview?: boolean;
  /**
   * Full URL to load gtag.js first-party from a tagging server, used verbatim
   * (e.g. `https://example.com/metrics/tag_serving_path/`). Requires a
   * configured tag serving path in the server container. Falls back to
   * googletagmanager.com if the script fails to load.
   * @see https://developers.google.com/tag-platform/tag-manager/server-side/dependency-serving
   */
  scriptSrc?: string;
  server_container_url?: string;
  /**
   * Lowercase the event name and replace its spaces with underscores. Applies
   * to the event name only, never to parameter names. Set `false` to send the
   * name exactly as configured.
   * @default true
   */
  snakeCase?: boolean;
  transport_url?: string;
}

// Google Ads specific settings
export interface AdsSettings extends BaseSettings {
  conversionId: string;
  currency?: string;
  /** Enhanced conversions: maps walkerOS event fields to Google user_data fields. */
  enhancedConversions?: UserDataMapping;
}

export interface UserDataMapping {
  email?: WalkerOSMapping.Value;
  phone_number?: WalkerOSMapping.Value;
  address?: {
    first_name?: WalkerOSMapping.Value;
    last_name?: WalkerOSMapping.Value;
    street?: WalkerOSMapping.Value;
    city?: WalkerOSMapping.Value;
    region?: WalkerOSMapping.Value;
    postal_code?: WalkerOSMapping.Value;
    country?: WalkerOSMapping.Value;
  };
}

// Floodlight (Campaign Manager 360) specific settings
export interface FloodlightSettings extends BaseSettings {
  advertiserId: string;
  /** Enhanced conversions: maps walkerOS event fields to Google user_data fields. */
  enhancedConversions?: UserDataMapping;
}

// Google Ads specific mapping
export interface AdsMapping {
  label?: string; // Conversion label for this specific event
  /** Send the event as `purchase`, the only name Google reads products from. */
  purchase?: boolean;
}

// Floodlight specific mapping
export interface FloodlightMapping {
  /**
   * The activity this event counts for, as Google writes it:
   * `<group>/<activity>+<counting method>`. A list counts it for each.
   */
  activity?: string | string[];
}

// GTM specific settings
export interface GTMSettings extends BaseSettings {
  containerId: string;
  dataLayer?: string;
  domain?: string;
}

// Unified mapping interface
export interface Mapping {
  ga4?: GA4Mapping;
  ads?: AdsMapping;
  floodlight?: FloodlightMapping;
  gtm?: GTMMapping;
}

// GA4-specific mapping
export interface GA4Mapping {}

// GTM specific mapping
export interface GTMMapping {}

export type Rule = WalkerOSMapping.Rule<Mapping>;
export type Rules = WalkerOSMapping.Rules<Rule>;
export type Param = WalkerOSMapping.Value;

/**
 * Reports a line about a mapped value through the collector's cause log; the
 * context names the mapping key, never its value. Code `mapping` unless named.
 */
export type ReportParam = (
  message: string,
  context: Record<string, unknown>,
  level?: 'error' | 'warn',
  code?: string,
) => void;

export type Parameters = Gtag.ControlParams &
  Gtag.EventParams &
  Gtag.CustomParams;
