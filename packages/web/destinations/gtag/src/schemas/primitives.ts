import { z } from '@walkeros/core/dev';

/**
 * Consent Mode Configuration
 * Can be false (disabled), true (use defaults), or custom mapping
 */
export const ConsentModeSchema = z.union([
  z.boolean(),
  z.record(z.string(), z.union([z.string(), z.array(z.string())])),
]);

export const GA4SettingsSchema = z.object({
  measurementId: z
    .string()
    .regex(/^G-[A-Z0-9]+$/, 'Must be a valid GA4 Measurement ID (G-XXXXXXXXXX)')
    .describe('GA4 Measurement ID from Google Analytics (like G-XXXXXXXXXX)'),
  debug: z
    .boolean()
    .describe(
      'Sends debug_mode: true with every event (like true). Test mode while on: GA4 records these events and also shows them in DebugView',
    )
    .optional(),
  init: z
    .boolean()
    .describe(
      'Set to false when an external tag manager already configures this measurement ID: walkerOS then skips the gtag bootstrap (js, config and the script load) and only sends events, routed via send_to (default: true)',
    )
    .optional(),
  pageview: z
    .boolean()
    .describe(
      "Set to false to stop gtag's own page_view on config (sends send_page_view: false), so a pushed page view is not counted twice. Page views from the web stream's enhanced measurement of history changes still fire (default: true)",
    )
    .optional(),
  scriptSrc: z
    .string()
    .url()
    .describe(
      "Full URL to load gtag.js first-party, used verbatim without the measurement ID: a tagging server's tag serving path (like https://example.com/metrics/tag_serving_path/) or Google tag gateway's measurement path (like https://example.com/metrics/); falls back to googletagmanager.com if it fails to load",
    )
    .optional(),
  server_container_url: z
    .string()
    .url()
    .describe(
      'Server-side GTM container URL (like https://server-container.com)',
    )
    .optional(),
  snakeCase: z
    .boolean()
    .describe(
      'Lowercase the event name and replace its spaces with underscores (like true). Applies to the event name only, never to parameter names',
    )
    .optional(),
  transport_url: z
    .string()
    .url()
    .describe(
      'Custom transport URL for GA4 hits, an origin (like https://collect.example.com); passed to gtag config as written',
    )
    .optional(),
  data: z.any().describe('Custom data mapping configuration').optional(),
});

/**
 * User Data Mapping Schema
 * Maps walkerOS event fields to Google's user_data structure
 */
export const UserDataMappingSchema = z.object({
  email: z
    .any()
    .describe('Mapping value for user email (like user.email)')
    .optional(),
  phone_number: z
    .any()
    .describe(
      'Mapping value for the phone number in E.164 format, a leading + and the country code (like user.phone holding +491701234567). A value without + is sent as mapped with a WARN',
    )
    .optional(),
  address: z
    .object({
      first_name: z
        .any()
        .describe('Mapping value for first name (like data.firstName)')
        .optional(),
      last_name: z
        .any()
        .describe('Mapping value for last name (like data.lastName)')
        .optional(),
      street: z.any().describe('Mapping value for street address').optional(),
      city: z
        .any()
        .describe('Mapping value for city (like user.city)')
        .optional(),
      region: z
        .any()
        .describe('Mapping value for region/state (like user.region)')
        .optional(),
      postal_code: z
        .any()
        .describe('Mapping value for postal/zip code (like user.zip)')
        .optional(),
      country: z
        .any()
        .describe('Mapping value for country (like user.country)')
        .optional(),
    })
    .describe('Address mapping for enhanced conversions')
    .optional(),
});

/**
 * Google Ads Settings Schema
 * Configuration for Google Ads conversions
 */
export const AdsSettingsSchema = z.object({
  conversionId: z
    .string()
    .regex(/^AW-[0-9]+$/, 'Must be a valid Ads Conversion ID (AW-XXXXXXXXXX)')
    .describe('Google Ads Conversion ID (required)'),
  currency: z
    .string()
    .length(3)
    .describe(
      'ISO 4217 currency of every conversion (like USD), sent only when set; a mapped currency replaces it. A conversion with a value and neither is sent without currency, with a WARN',
    )
    .optional(),
  data: z
    .any()
    .describe('Custom data mapping (WalkerOS.Mapping.Value | Values)')
    .optional(),
  enhancedConversions: UserDataMappingSchema.describe(
    'Enhanced conversions: maps event fields to Google user_data for improved measurement accuracy',
  ).optional(),
});

/**
 * Floodlight Settings Schema
 * Configuration for Floodlight conversions
 */
export const FloodlightSettingsSchema = z.object({
  advertiserId: z
    .string()
    .regex(/^DC-[0-9]+$/, 'Must be a Floodlight advertiser ID (DC-XXXXXXX)')
    .describe(
      'Floodlight configuration ID with DC- in front (like DC-1234567): the src= number of a Floodlight tag, the Advertiser ID of the tag in Google Tag Manager, not the advertiser ID of Display & Video 360',
    ),
  data: z
    .any()
    .describe(
      'Mapping for every activity of this destination, laid over the mapped data (like { map: { u1: globals.language } })',
    )
    .optional(),
  enhancedConversions: UserDataMappingSchema.describe(
    'Enhanced conversions: maps event fields to Google user_data, sent with every activity of this destination',
  ).optional(),
});

/**
 * GTM Settings Schema
 * Configuration for Google Tag Manager
 */
export const GTMSettingsSchema = z.object({
  containerId: z
    .string()
    .regex(/^GTM-[A-Z0-9]+$/, 'Must be a valid GTM Container ID (GTM-XXXXXXX)')
    .describe('GTM Container ID (required)'),
  dataLayer: z
    .string()
    .describe('Custom dataLayer variable name (default: dataLayer)')
    .optional(),
  domain: z
    .string()
    .describe(
      'URL the container ID is appended to, up to and including ?id= (like https://gtm.example.com/gtm.js?id=; default: https://www.googletagmanager.com/gtm.js?id=)',
    )
    .optional(),
  data: z
    .any()
    .describe('Custom data mapping (WalkerOS.Mapping.Value | Values)')
    .optional(),
});
