import { z } from '@walkeros/core/dev';

export const SettingsSchema = z
  .object({
    url: z.string().url().describe('The API endpoint URL to send events to'),
    headers: z
      .record(z.string(), z.string())
      .describe('Custom HTTP headers to include with requests')
      .optional(),
    method: z
      .enum(['POST', 'PUT', 'PATCH', 'DELETE'])
      .describe('HTTP method to use (default: POST)')
      .optional(),
    transform: z
      .any()
      .describe(
        'Function to transform event data before sending (like (data, config, mapping) => JSON.stringify(data))',
      )
      .optional(),
    timeout: z
      .number()
      .positive()
      .describe(
        "Request timeout in milliseconds (default: the destination's config.timeout; keep it at or under that)",
      )
      .optional(),
  })
  .strict();

export type Settings = z.infer<typeof SettingsSchema>;
