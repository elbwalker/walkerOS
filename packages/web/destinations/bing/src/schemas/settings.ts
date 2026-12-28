import { z } from '@walkeros/core/dev';

export const SettingsSchema = z
  .object({
    tagId: z
      .string()
      .min(1)
      .describe(
        'The UET tag ID, a number from Microsoft Advertising under Conversions, UET (like 12345678)',
      ),
  })
  .strict();

export type Settings = z.infer<typeof SettingsSchema>;
