import { z } from '@walkeros/core/dev';

export const SettingsSchema = z
  .object({
    pixelId: z
      .string()
      .regex(/^[a-zA-Z0-9]+$/)
      .describe(
        "The Pixel ID in X's Events Manager, the middle part of an Event ID (o8z6j in tw-o8z6j-o8z21)",
      ),
    doNotHash: z
      .array(z.enum(['email', 'phone']))
      .describe(
        'Keys of user_data whose mapped value is already a SHA-256 digest: sent as mapped, neither trimmed nor put into E.164',
      )
      .optional(),
  })
  .strict();

export type Settings = z.infer<typeof SettingsSchema>;
