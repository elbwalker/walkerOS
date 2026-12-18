import { schemas, z } from '@walkeros/core/dev';

export const SettingsSchema = z
  .object({
    token: z
      .string()
      .startsWith('xoxb-')
      .describe(
        'Slack Bot token (xoxb-...). Enables Web API mode. Mutually exclusive with webhookUrl.',
      )
      .optional(),
    webhookUrl: schemas.SecureUrlSchema.describe(
      'Incoming Webhook URL. Enables webhook mode. Mutually exclusive with token.',
    ).optional(),
    channel: z
      .string()
      .describe(
        'Default Slack channel ID or name (e.g. "#alerts" or "C024BE91L"). Required for Web API mode unless every rule supplies one. Ignored in webhook mode.',
      )
      .optional(),
    text: z
      .string()
      .describe(
        'Default text template. Supports `${data.field}` interpolation against the walkerOS event; each value is escaped, so its &, < and > show as written.',
      )
      .optional(),
    blocks: z
      .array(z.record(z.string(), z.unknown()))
      .describe(
        'Default Block Kit blocks applied when no mapping override is set.',
      )
      .optional(),
    includeHeader: z
      .boolean()
      .describe(
        'Auto-add an event-name header block when generating default blocks. Default: true.',
      )
      .optional(),
    unfurlLinks: z
      .boolean()
      .describe(
        'Enable link unfurling. Default: false (cleaner for automated alerts).',
      )
      .optional(),
    unfurlMedia: z
      .boolean()
      .describe('Enable media unfurling. Default: false.')
      .optional(),
    mrkdwn: z
      .boolean()
      .describe('Use mrkdwn formatting in text. Default: true.')
      .optional(),
    threadTs: z
      .string()
      .describe(
        'Static thread_ts for replies (rarely set at destination level).',
      )
      .optional(),
    retryConfig: z
      .enum(['default', 'none'])
      .describe(
        'Web API retry policy. "default" retries twice inside config.timeout (a quarter of it per request, a tenth of it between), "none" sends once. Default: "default".',
      )
      .optional(),
  })
  .strict()
  .refine((v) => Boolean(v.token) !== Boolean(v.webhookUrl), {
    message: 'Provide exactly one of `token` or `webhookUrl`.',
  })
  // The same rule in JSON Schema: each alternative requires one credential.
  .meta({ oneOf: [{ required: ['token'] }, { required: ['webhookUrl'] }] });

export type Settings = z.infer<typeof SettingsSchema>;
