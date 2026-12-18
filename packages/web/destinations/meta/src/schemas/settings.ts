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
    dataProcessingOptions: z
      .object({
        options: z
          .array(z.literal('LDU'))
          .describe("['LDU'] turns Limited Data Use on, [] leaves it off."),
        country: z
          .number()
          .int()
          .optional()
          .describe(
            'Country code: 1 is the United States, 0 lets Meta geolocate.',
          ),
        state: z
          .number()
          .int()
          .optional()
          .describe('State code: 1000 is California, 0 lets Meta geolocate.'),
      })
      .strict()
      .optional()
      .describe(
        "Meta's Limited Data Use, sent as fbq('dataProcessingOptions', options, country, state) before fbq('init'). Set country and state together; without them the call carries the options only.",
      ),
  })
  .strict();

export type Settings = z.infer<typeof SettingsSchema>;
