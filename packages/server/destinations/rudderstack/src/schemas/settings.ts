import { schemas, z } from '@walkeros/core/dev';

export const SettingsSchema = z
  .object({
    writeKey: z
      .string()
      .min(1)
      .describe(
        'RudderStack source write key. Find it in the RudderStack dashboard under Sources > Setup.',
      ),
    dataPlaneUrl: schemas.SecureUrlSchema.describe(
      "Your workspace's own RudderStack data plane URL. Required. Find it at the top of the Connections page in your RudderStack dashboard.",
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
    path: z.string().describe('API path route (like /v1/batch).').optional(),
    flushAt: z
      .number()
      .int()
      .positive()
      .describe(
        'Events the SDK sends in one request. Each push and each config.batch batch flushes the SDK and waits until its calls are sent. Default: 20.',
      )
      .optional(),
    flushInterval: z
      .number()
      .int()
      .positive()
      .describe('Max milliseconds before auto-flush. Default: 10000.')
      .optional(),
    maxQueueSize: z
      .number()
      .int()
      .positive()
      .describe(
        'Maximum batch payload size in bytes. Default: 460800 (450 KB).',
      )
      .optional(),
    maxInternalQueueSize: z
      .number()
      .int()
      .positive()
      .describe('Maximum in-memory queue length. Default: 20000.')
      .optional(),
    logLevel: z
      .enum(['log', 'debug', 'info', 'warn', 'error', 'none'])
      .describe(
        "The SDK's own console log level: 'log', 'debug', 'info', 'warn', 'error' or 'none'. Default: 'none'. The SDK writes to the console, outside the flow's logger, and at info it prints a whole event over 32 KB, personal data included.",
      )
      .optional(),
    retryCount: z
      .number()
      .int()
      .min(0)
      .describe(
        'Retries the SDK makes for a failed request, a tenth of config.timeout apart. Default: 2, which ends within config.timeout. A value set here wins.',
      )
      .optional(),
    timeout: z
      .number()
      .int()
      .positive()
      .describe(
        'Time one request may take, in milliseconds. Default: a quarter of config.timeout (2500 at the 10 s default). A value set here wins.',
      )
      .optional(),
    enable: z
      .boolean()
      .describe('Set to false to no-op all SDK calls. Default: true.')
      .optional(),
    gzip: z
      .boolean()
      .describe('Enable gzip compression for requests. Default: true.')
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
    integrations: z
      .record(z.string(), z.unknown())
      .describe(
        'Which RudderStack destinations receive the calls, sent on every call. Example: { "All": false, "Mixpanel": true }.',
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
