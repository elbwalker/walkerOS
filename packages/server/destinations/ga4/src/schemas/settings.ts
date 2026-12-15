import { z } from '@walkeros/core/dev';
import { ConsentModeSchema, MeasurementIdSchema } from './primitives';

export const SettingsSchema = z
  .object({
    measurementId: MeasurementIdSchema.describe(
      'GA4 measurement id of the web data stream (like G-ABC123XYZ)',
    ),
    apiSecret: z
      .string()
      .min(1)
      .describe(
        'Measurement Protocol API secret: GA4 Admin > Data streams > the stream > Measurement Protocol API secrets (like Ab12Cd34...)',
      ),
    region: z
      .enum(['eu', 'global'])
      .describe(
        "Collection region: eu sends to Google's EU endpoint, global to its global one (default eu)",
      )
      .optional(),
    como: ConsentModeSchema.describe(
      'Maps walkerOS consent keys to the ad signals ad_user_data and ad_personalization: true or unset maps marketing to both, an object sets your own map, false sends no consent (like { "ads": ["ad_user_data", "ad_personalization"] })',
    ).optional(),
    validateOnly: z
      .boolean()
      .describe(
        "Send every event to Google's validation server, which answers with the problems it finds and records nothing; a refusal fails the push with validation (like true while setting up)",
      )
      .optional(),
  })
  .strict();

export type Settings = z.infer<typeof SettingsSchema>;
