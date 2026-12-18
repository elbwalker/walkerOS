import { schemas, z } from '@walkeros/core/dev';

export const SettingsSchema = z
  .object({
    writeKey: z
      .string()
      .min(1)
      .describe(
        'Segment source write key. Find it in your Segment workspace under Connections > Sources > Settings > API Keys. Segment answers 200 to a wrong write key and drops its events, so every push reports delivered: check the source Debugger after the first events.',
      ),
    userId: z
      .string()
      .describe(
        'walkerOS mapping value path to resolve userId from each event (like user.id).',
      )
      .optional(),
    anonymousId: z
      .union([z.string(), z.array(z.string())])
      .describe(
        'walkerOS mapping value path to resolve anonymousId from each event, or a list of paths, the first that resolves. Default: ["user.device", "user.session"].',
      )
      .optional(),
    host: schemas.SecureUrlSchema.describe(
      'Base URL of Segment API. Set to https://events.eu1.segmentapis.com for EU endpoint. A workspace in another region than its host answers 200 and drops every event, so every push reports delivered.',
    ).optional(),
    path: z.string().describe('API path route (like /v1/batch).').optional(),
    flushAt: z
      .number()
      .int()
      .positive()
      .describe(
        'Events the SDK sends in one request. Each push and each config.batch batch flushes the SDK and waits until Segment delivered its calls. Default: 15.',
      )
      .optional(),
    flushInterval: z
      .number()
      .int()
      .positive()
      .describe('Max milliseconds before auto-flush. Default: 10000.')
      .optional(),
    maxRetries: z
      .number()
      .int()
      .min(0)
      .describe(
        "Retries the SDK makes for a failed request. Default: as many as fit config.timeout with the SDK's backoff (one at the 10 s default, two from 24 s). A value set here wins.",
      )
      .optional(),
    httpRequestTimeout: z
      .number()
      .int()
      .positive()
      .describe(
        'Time one request may take, in milliseconds. Default: a quarter of config.timeout (2500 at the 10 s default). A value set here wins.',
      )
      .optional(),
    disable: z
      .boolean()
      .describe(
        'Completely disable the SDK (no-ops all calls). Default: false.',
      )
      .optional(),
    identify: z
      .unknown()
      .describe(
        'Destination-level identity mapping. Resolves to { userId?, traits? }. identify() fires when the visitor (userId or anonymousId) or the traits differ from the previous identify call this destination sent.',
      )
      .optional(),
    group: z
      .unknown()
      .describe(
        'Destination-level group mapping. Resolves to { groupId, traits? }. group() fires when the groupId, the visitor (userId or anonymousId) or the traits differ from the previous group call this destination sent.',
      )
      .optional(),
    consent: z
      .record(z.string(), z.string())
      .describe(
        'Mapping from walkerOS consent keys to Segment categoryPreferences keys, sent as context.consent on every call: each mapped category is true where the event\'s consent grants its key, else false. Example: { "marketing": "Advertising", "analytics": "Analytics" }.',
      )
      .optional(),
    integrations: z
      .record(z.string(), z.unknown())
      .describe(
        'Which Segment destinations receive the calls, sent on every call. Example: { "All": false, "Mixpanel": true }.',
      )
      .optional(),
    context: z
      .unknown()
      .describe(
        'Mapping for every call\'s context, resolved against { ingest, event }. Example: { "map": { "ip": ["ingest.ip", "event.user.ip"] } }. Nothing is filled unless mapped; a rule\'s context is merged over it.',
      )
      .optional(),
  })
  .strict();

export type Settings = z.infer<typeof SettingsSchema>;
