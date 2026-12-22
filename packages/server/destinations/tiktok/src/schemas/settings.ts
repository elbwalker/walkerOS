import { schemas, z } from '@walkeros/core/dev';
import { doNotHashKeys, userDataKeys } from '../hash';

const InputSchema = z.union([
  schemas.MappingSchemas.ValueSchema,
  z.literal(false),
]);

export const SettingsSchema = z
  .object({
    pixelCode: z
      .string()
      .min(1)
      .describe('TikTok Pixel Code from Events Manager (like C0ABCDEF12345)'),
    accessToken: z
      .string()
      .min(1)
      .describe('Events API access token from TikTok Events Manager'),
    url: schemas.SecureUrlSchema.describe(
      'Custom Events API endpoint URL',
    ).optional(),
    test_event_code: z
      .string()
      .describe(
        'Test event code from Events Manager > Test Events > Test Server Events, sent at the top level of every request (like TEST123). Test mode while set: TikTok shows these events under Test Events; remove it before going live',
      )
      .optional(),
    ...schemas.createHashSettingsSchema(doNotHashKeys).shape,
    user_data: z
      .partialRecord(z.enum(userDataKeys), schemas.MappingSchemas.ValueSchema)
      .describe(
        "Mapping of TikTok user parameters to event values, applied to every event. Keys must be the user parameter names of TikTok's Events API 2.0, such as email and phone; any other key is left out (like { email: 'user.email', phone: 'user.phone' })",
      )
      .optional(),
    partner_name: z
      .string()
      .describe('Partner name for TikTok attribution (default walkerOS)')
      .optional(),
    ip: InputSchema.describe(
      'Client IP, sent as user.ip. Resolves against { ingest, event }. Default: ["ingest.ip", "event.user.ip"]. false switches it off. A mapping that names user_data.ip replaces the default, also when it resolves to nothing.',
    ).optional(),
    userAgent: InputSchema.describe(
      'Client user agent, sent as user.user_agent. Resolves against { ingest, event }. Default: ["ingest.userAgent", "event.user.userAgent"]. false switches it off. A mapping that names user_data.user_agent replaces the default, also when it resolves to nothing.',
    ).optional(),
  })
  .strict();

export type Settings = z.infer<typeof SettingsSchema>;
