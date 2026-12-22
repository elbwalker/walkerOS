import { schemas, z } from '@walkeros/core/dev';
import { normalizers, userDataKeys } from '../hash';
import { ActionSourceSchema } from './primitives';

const InputSchema = z.union([
  schemas.MappingSchemas.ValueSchema,
  z.literal(false),
]);

export const SettingsSchema = z
  .object({
    accessToken: z
      .string()
      .min(1)
      .describe(
        'Reddit Conversion Access Token for Bearer authentication (like rdt_ABC123...)',
      ),
    pixelId: z
      .string()
      .min(1)
      .describe(
        'Reddit Pixel ID used as the API path parameter (like a2_abcdef123456)',
      ),
    action_source: ActionSourceSchema.describe(
      'Channel of the conversion, sent as events[].action_source: WEBSITE, APP, PHYSICAL_STORE or OTHER (like WEBSITE). Reddit takes WEBSITE when it is unset',
    ).optional(),
    ...schemas.createHashSettingsSchema(Object.keys(normalizers)).shape,
    test_mode: z
      .boolean()
      .describe(
        'Sends test_mode: true in the request body (like true). Test mode while on: Reddit validates these events and posts none to the account',
      )
      .optional(),
    url: schemas.SecureUrlSchema.describe(
      'Custom base URL for the Reddit Conversions API, ending in /; the pixel ID is appended (like https://ads-api.reddit.com/api/v2.0/conversions/events/)',
    ).optional(),
    user_data: z
      .partialRecord(z.enum(userDataKeys), schemas.MappingSchemas.ValueSchema)
      .describe(
        "Mapping of Reddit user parameters to event values, applied to every event. Keys must be the user parameter names of Reddit's Conversions API: email, external_id, ip_address, phone_number, idfa and aaid are hashed, user_agent, uuid, screen_dimensions, opt_out and data_processing_options sent as mapped; any other key is left out (like { email: 'user.email', external_id: 'user.id' })",
      )
      .optional(),
    ip: InputSchema.describe(
      'Client IP, sent as user.ip_address (hashed). Resolves against { ingest, event }. Default: ["ingest.ip", "event.user.ip"]. false switches it off. A mapping that names user.ip_address replaces the default, also when it resolves to nothing.',
    ).optional(),
    userAgent: InputSchema.describe(
      'Client user agent, sent as user.user_agent (as is, never hashed). Resolves against { ingest, event }. Default: ["ingest.userAgent", "event.user.userAgent"]. false switches it off. A mapping that names user.user_agent replaces the default, also when it resolves to nothing.',
    ).optional(),
  })
  .strict();

export type Settings = z.infer<typeof SettingsSchema>;
