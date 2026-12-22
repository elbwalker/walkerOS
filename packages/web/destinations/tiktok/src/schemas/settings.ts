import { z } from '@walkeros/core/dev';

export const SettingsSchema = z
  .object({
    apiKey: z
      .string()
      .min(1)
      .describe(
        'Your TikTok Pixel ID. Find it in TikTok Ads Manager under "Assets" → "Events" → "Web Events" → select your pixel → "Setup Web Event" → "Pixel ID".',
      ),
    limited_data_use: z
      .boolean()
      .describe(
        'Restrict data use for compliance with U.S. state privacy laws. Forwarded to ttq.load(); when unset, the TikTok default applies.',
      )
      .optional(),
    deleteOnRevoke: z
      .boolean()
      .describe(
        "A consent revocation calls ttq.revokeConsent(), which stops the Pixel and deletes the person's earlier website data at TikTok. Default: unset, a revocation calls ttq.holdConsent(), which holds the Pixel's reports until a later grant.",
      )
      .optional(),
    identify: z
      .unknown()
      .describe(
        'walkerOS mapping value resolving to an Advanced Matching object with any of: email, phone_number, external_id. The destination passes the values to ttq.instance(apiKey).identify() unhashed; TikTok states that its Pixel hashes email and phone number (SHA-256).',
      )
      .optional(),
  })
  // Pass-through settings are loose: every other TikTok option (such as
  // historyObserver) is forwarded to ttq.load() as given.
  .loose();

export type Settings = z.infer<typeof SettingsSchema>;
