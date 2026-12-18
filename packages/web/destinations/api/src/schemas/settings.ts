import { z } from '@walkeros/core/dev';

export const SettingsSchema = z
  .object({
    url: z
      .string()
      .url()
      .describe(
        'The HTTP endpoint URL to send events to (like https://api.example.com/events)',
      ),
    headers: z
      .record(z.string(), z.string())
      .describe(
        "Additional HTTP headers to include with requests (like { 'Content-Type': 'application/json' }). Every visitor's browser receives them, so a header may carry a public key but never a secret.",
      )
      .optional(),
    method: z.string().default('POST').describe('HTTP method for the request'),
    transform: z
      .any()
      .describe(
        'Function to transform event data before sending (like (data, config, mapping) => JSON.stringify(data))',
      )
      .optional(),
    transport: z
      .enum(['fetch', 'xhr', 'beacon'])
      .default('fetch')
      .describe(
        'Transport method for sending requests. A beacon is always a POST without headers; beacon and xhr send cookies and the Referer.',
      ),
    credentials: z
      .enum(['omit', 'same-origin', 'include'])
      .describe(
        "Cookies a fetch request sends (default: 'omit'); set 'include' where the endpoint needs them. Transport fetch only.",
      )
      .optional(),
    referrerPolicy: z
      .enum([
        'no-referrer',
        'no-referrer-when-downgrade',
        'origin',
        'origin-when-cross-origin',
        'same-origin',
        'strict-origin',
        'strict-origin-when-cross-origin',
        'unsafe-url',
      ])
      .describe(
        "Referer a fetch request sends (default: 'no-referrer', the page address stays out). Transport fetch only.",
      )
      .optional(),
  })
  .strict()
  .refine(
    (s) =>
      s.transport !== 'beacon' || !s.headers || !Object.keys(s.headers).length,
    {
      message:
        'API destination cannot send settings.headers with transport beacon',
    },
  )
  .refine(
    (s) => s.transport !== 'beacon' || s.method.toUpperCase() === 'POST',
    {
      message:
        'API destination cannot send a method other than POST with transport beacon',
    },
  )
  // The same rules in JSON Schema: a beacon carries no headers and only POST.
  .meta({
    if: {
      properties: { transport: { const: 'beacon' } },
      required: ['transport'],
    },
    then: {
      properties: {
        headers: { maxProperties: 0 },
        method: { pattern: '^[Pp][Oo][Ss][Tt]$' },
      },
    },
  });

export type Settings = z.infer<typeof SettingsSchema>;
