import { z } from '@walkeros/core/dev';

export const SettingsSchema = z
  .object({
    pixelId: z
      .string()
      .regex(/^[a-z]\d_[a-zA-Z0-9]+$/)
      .describe(
        "The Pixel ID in Reddit's Events Manager, with its prefix (like a2_abcdef123456)",
      ),
    doNotHash: z
      .array(z.enum(['email', 'external_id', 'phone_number']))
      .describe(
        'Keys of user whose mapped value is already a SHA-256 digest: sent as mapped, neither trimmed nor put into E.164',
      )
      .optional(),
  })
  .strict();

export type Settings = z.infer<typeof SettingsSchema>;
