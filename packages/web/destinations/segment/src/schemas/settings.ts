import { z } from '@walkeros/core/dev';

export const SettingsSchema = z
  .object({
    apiKey: z
      .string()
      .min(1)
      .describe(
        'Your Segment source write key. Find it in your Segment workspace under Connections, Sources, Settings, API Keys. Maps to `writeKey` in the Analytics.js `load()` call (like a1B2c3D4e5F6a1B2c3D4e5F6a1B2c3D4).',
      ),
    cdnURL: z
      .string()
      .describe(
        'Custom CDN host Analytics.js fetches its settings from, for a self-hosted proxy. Passed as cdnURL in the first load() argument. Default: https://cdn.segment.com.',
      )
      .optional(),
    initialPageview: z
      .boolean()
      .describe(
        'When true, the SDK fires an automatic initial page() call on load. Default: false (walkerOS sources handle page tracking, so this is disabled to avoid duplicate page views).',
      )
      .optional(),
    useQueryString: z
      .boolean()
      .describe(
        'When true, Analytics.js reads ajs_uid, ajs_aid and ajs_event from the page URL, so a link can identify the visitor as another user and send events walkerOS did not make. Default: false (Segment itself defaults to true).',
      )
      .optional(),
    disableClientPersistence: z
      .boolean()
      .describe(
        'When true, prevents any cookie or localStorage writes. Useful for privacy-conscious setups. Default: false.',
      )
      .optional(),
    disableAutoISOConversion: z
      .boolean()
      .describe(
        'Disable automatic ISO string → Date conversion. Default: false.',
      )
      .optional(),
    retryQueue: z
      .boolean()
      .describe('Retry failed events. Default: true.')
      .optional(),
    obfuscate: z
      .boolean()
      .describe('Obfuscate event payloads. Default: false.')
      .optional(),
    integrations: z
      .record(z.string(), z.unknown())
      .describe(
        'Enable/disable downstream Segment destinations. Example: { "All": true, "Mixpanel": false }. With "All": false, "Segment.io": true is added unless you set that key, because Analytics.js would otherwise send nothing to Segment itself. Set "Segment.io": false to send only to destinations loaded in the browser.',
      )
      .optional(),
    identify: z
      .unknown()
      .describe(
        'Destination-level identity mapping. Resolves to an object with any of: userId, traits, anonymousId. Resolved on every push: analytics.identify fires on the first push and when userId or traits change, and on every push while anonymousId is set. Once userId stops resolving, analytics.reset() releases the id set earlier.',
      )
      .optional(),
    group: z
      .unknown()
      .describe(
        'Destination-level group mapping. Resolves to an object with: groupId, traits. Fires on the first push and re-fires on change.',
      )
      .optional(),
    consent: z
      .record(z.string(), z.string())
      .describe(
        'Mapping from walkerOS consent keys → Segment `categoryPreferences` keys. Example: { "marketing": "Advertising", "analytics": "Analytics" }. Only mapped keys are forwarded; when omitted, no consent context is sent.',
      )
      .optional(),
  })
  // Pass-through settings are loose: every other Analytics.js InitOptions
  // key is forwarded to load() as given.
  .loose();

export type Settings = z.infer<typeof SettingsSchema>;
