import { schemas, z } from '@walkeros/core/dev';
import { normalizers, userDataKeys } from '../hash';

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
        'Long-lived Conversions API access token from Snapchat Ads Manager',
      ),
    pixelId: z.string().min(1).describe('Snap Pixel ID'),
    url: schemas.SecureUrlSchema.describe(
      'Custom Conversions API base URL, ending in / (default https://tr.snapchat.com/v3/)',
    ).optional(),
    action_source: z
      .enum(['WEB', 'MOBILE_APP', 'OFFLINE'])
      .describe(
        'Event action source (default WEB). MOBILE_APP needs app_data mapped at the event root and the Snap App ID as pixelId',
      )
      .optional(),
    ...schemas.createHashSettingsSchema(Object.keys(normalizers)).shape,
    user_data: z
      .partialRecord(z.enum(userDataKeys), schemas.MappingSchemas.ValueSchema)
      .describe(
        "Mapping of Snapchat user_data parameters to event values, applied to every event. Keys must be the user_data parameter names of Snapchat's Conversions API, such as em and ph; any other key is left out (like { em: 'user.email', ph: 'user.phone' })",
      )
      .optional(),
    testMode: z
      .boolean()
      .describe(
        'Sends events to /events/validate instead of /events (like true). Test mode while on: Snap validates these events and records none',
      )
      .optional(),
    ip: InputSchema.describe(
      'Client IP, sent as user_data.client_ip_address. Resolves against { ingest, event }. Default: ["ingest.ip", "event.user.ip"]. false switches it off. A mapping that names user_data.client_ip_address replaces the default, also when it resolves to nothing.',
    ).optional(),
    userAgent: InputSchema.describe(
      'Client user agent, sent as user_data.client_user_agent. Resolves against { ingest, event }. Default: ["ingest.userAgent", "event.user.userAgent"]. false switches it off. A mapping that names user_data.client_user_agent replaces the default, also when it resolves to nothing.',
    ).optional(),
  })
  .strict();

export type Settings = z.infer<typeof SettingsSchema>;
