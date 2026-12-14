import { z } from '@walkeros/core/dev';
import { PixelId } from './primitives';

export const SettingsSchema = z
  .object({
    pixelId: PixelId.describe(
      'Your Meta Pixel ID from Facebook Business Manager (like 1234567890)',
    ),
    autoConfig: z
      .boolean()
      .optional()
      .describe(
        "Meta's automatic configuration: the pixel sends button clicks and page metadata on its own. Default: unset, which keeps Meta's default (on). false switches it off.",
      ),
  })
  .strict();

export type Settings = z.infer<typeof SettingsSchema>;
