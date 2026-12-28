import { schemas, z } from '@walkeros/core/dev';
import { hashKeys } from '../user';

export const SettingsSchema = z
  .object({
    pixelId: z
      .string()
      .min(1)
      .describe(
        "The Pixel ID of the web data source in OpenAI's Ads Manager, under Conversions (like px_abc123)",
      ),
    ...schemas.createHashSettingsSchema(hashKeys).shape,
  })
  .strict();

export type Settings = z.infer<typeof SettingsSchema>;
