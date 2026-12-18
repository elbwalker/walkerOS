import { z } from '@walkeros/core/dev';

/**
 * Snowplow-specific settings schema (similar to GA4Settings in gtag)
 */
export const SnowplowSettingsSchema = z
  .object({
    actionSchema: z.string().optional().describe('Ecommerce action schema URI'),
  })
  .strict();

/**
 * Tracker contexts schema
 */
export const TrackerContextsSchema = z
  .object({
    webPage: z.boolean().optional().describe('Web page context'),
    session: z
      .boolean()
      .optional()
      .describe('Client session context - enables client_session schema'),
    browser: z.boolean().optional().describe('Browser context'),
  })
  .strict();

/**
 * Anonymous tracking configuration schema
 */
export const AnonymousTrackingConfigSchema = z.object({
  withServerAnonymisation: z
    .boolean()
    .optional()
    .describe('Request server-side anonymisation'),
  withSessionTracking: z
    .boolean()
    .optional()
    .describe('Continue session tracking in anonymous mode'),
});

/**
 * Anonymous tracking schema - can be boolean or config object
 */
export const AnonymousTrackingSchema = z.union([
  z.boolean(),
  AnonymousTrackingConfigSchema,
]);

/**
 * URL-based plugin schema
 */
export const UrlBasedPluginSchema = z.object({
  url: z.string().describe('Plugin script URL'),
  name: z
    .tuple([z.string(), z.string()])
    .describe('[globalName, constructorName]'),
  enableMethod: z.string().optional().describe('Override enable method name'),
  options: z
    .record(z.string(), z.unknown())
    .optional()
    .describe('Options for enable method'),
});

/**
 * Activity tracking configuration schema
 */
export const ActivityTrackingSchema = z.object({
  minimumVisitLength: z.number().int().describe('Seconds before first ping'),
  heartbeatDelay: z.number().int().describe('Seconds between pings'),
});

/**
 * Static global context schema
 */
export const StaticGlobalContextSchema = z.object({
  schema: z.string().describe('Iglu schema URI'),
  data: z.record(z.string(), z.unknown()).describe('Context data'),
});

/**
 * Configuration settings schema for Snowplow destination
 */
export const SettingsSchema = z
  .object({
    collectorUrl: z.string().describe('Snowplow collector endpoint URL'),
    scriptUrl: z
      .string()
      .optional()
      .describe(
        'URL of the Snowplow JavaScript tracker script, used with loadScript. Defaults to the jsdelivr CDN with the @latest tag; pin a version in production.',
      ),
    tracker: z
      .record(z.string(), z.any())
      .optional()
      .describe(
        'Browser-tracker functions for bundled mode (newTracker, trackSelfDescribingEvent and the optional others), set with $code: references',
      ),
    appId: z
      .string()
      .optional()
      .describe(
        'Application identifier, sent as app_id with every event. Default: walkerOS.',
      ),
    trackerName: z
      .string()
      .optional()
      .describe(
        'Tracker instance name every command of the destination names. Default: the destination id.',
      ),
    platform: z.string().optional().describe('Platform identifier'),
    snowplow: SnowplowSettingsSchema.optional().describe(
      'Snowplow-specific ecommerce configuration',
    ),
    // New tracker configuration options
    discoverRootDomain: z
      .boolean()
      .optional()
      .describe('Discover root domain for cookies'),
    cookieSameSite: z
      .enum(['Strict', 'Lax', 'None'])
      .optional()
      .describe('Cookie SameSite attribute'),
    appVersion: z.string().optional().describe('Application version'),
    contexts: TrackerContextsSchema.optional().describe(
      'Built-in context entities',
    ),
    // Anonymous tracking
    anonymousTracking: AnonymousTrackingSchema.optional().describe(
      'Enable anonymous tracking (no user identifiers)',
    ),
    respectDoNotTrack: z
      .boolean()
      .optional()
      .describe("Send nothing when the browser's Do Not Track is on"),
    stateStorageStrategy: z
      .enum(['cookieAndLocalStorage', 'cookie', 'localStorage', 'none'])
      .optional()
      .describe(
        'Where the tracker keeps its user and session ids. Default: cookieAndLocalStorage.',
      ),
    cookieDomain: z
      .string()
      .optional()
      .describe("The domain the tracker's cookies are set on"),
    cookieLifetime: z
      .number()
      .optional()
      .describe("How long the tracker's cookies last, in seconds"),
    // Plugins - validated loosely since BrowserPlugin is complex
    plugins: z
      .array(z.union([UrlBasedPluginSchema, z.any()]))
      .optional()
      .describe('Snowplow plugins'),
    // Activity tracking
    activityTracking: ActivityTrackingSchema.optional().describe(
      'Page ping configuration',
    ),
    // Global contexts - validated loosely to allow functions
    globalContexts: z
      .array(z.any())
      .optional()
      .describe('Global context entities'),
    trackPageView: z
      .boolean()
      .optional()
      .describe('Call trackPageView once right after the tracker starts'),
    pageViewEvent: z
      .string()
      .optional()
      .describe(
        'Event name that calls trackPageView instead of a self-describing event (like page view)',
      ),
    userId: z
      .unknown()
      .optional()
      .describe(
        'walkerOS mapping value resolving to the user id, set on every event where it differs from the last one set and null once it stops resolving; a value that is no string is sent with a WARN',
      ),
    page: z
      .object({
        type: z.unknown().describe('Mapping value resolving to the page type'),
        language: z
          .unknown()
          .optional()
          .describe('Mapping value resolving to the page language'),
        locale: z
          .unknown()
          .optional()
          .describe('Mapping value resolving to the page locale'),
      })
      .optional()
      .describe('Page context for setPageType (ecommerce plugin)'),
    consent: z
      .object({
        required: z
          .array(z.string())
          .optional()
          .describe('walkerOS consent groups to check'),
        basisForProcessing: z
          .string()
          .optional()
          .describe('Legal basis for processing under GDPR (default consent)'),
        consentUrl: z
          .string()
          .describe('URL of the privacy policy or consent document'),
        consentVersion: z
          .string()
          .describe(
            'Version of the consent document, at most 16 characters (a longer one is sent with a WARN)',
          ),
        domainsApplied: z
          .array(z.string())
          .describe('Domains where this consent applies'),
        gdprApplies: z
          .boolean()
          .optional()
          .describe('Whether GDPR applies to this user'),
        recordDenial: z
          .boolean()
          .optional()
          .describe(
            'Record a no too: the tracker switches to anonymous tracking with server anonymisation first, then sends a consent withdrawn record after an earlier grant or a deny record otherwise, listing only the scopes still granted; the next grant ends the anonymous tracking. Default: false, a no sends no record.',
          ),
      })
      .optional()
      .describe(
        'Consent records through the Enhanced Consent plugin: on every consent command, allow when every required scope is granted and selected when some are, listing the granted scopes',
      ),
  })
  .strict();

export type Settings = z.infer<typeof SettingsSchema>;
export type SnowplowSettings = z.infer<typeof SnowplowSettingsSchema>;
export type TrackerContexts = z.infer<typeof TrackerContextsSchema>;
export type UrlBasedPlugin = z.infer<typeof UrlBasedPluginSchema>;
export type ActivityTracking = z.infer<typeof ActivityTrackingSchema>;
