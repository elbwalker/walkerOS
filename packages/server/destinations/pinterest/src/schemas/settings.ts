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
        'Pinterest conversion access token for Bearer authentication (like pina_ABC123...)',
      ),
    adAccountId: z
      .string()
      .regex(/^[0-9]+$/, 'Ad account ID must contain only digits')
      .describe('Pinterest ad account ID from Ads Manager (like 123456789)'),
    action_source: ActionSourceSchema.describe(
      'Source of the event (web, app_android, app_ios, offline) (like web)',
    ).optional(),
    ...schemas.createHashSettingsSchema(Object.keys(normalizers)).shape,
    test: z
      .boolean()
      .describe(
        'Appends ?test=true to the API URL (like true). Test mode while on: Pinterest validates these events and records none',
      )
      .optional(),
    url: schemas.SecureUrlSchema.describe(
      'Custom base URL for the Pinterest Conversions API, ending in / (like https://api.pinterest.com/v5/)',
    ).optional(),
    user_data: z
      .partialRecord(z.enum(userDataKeys), schemas.MappingSchemas.ValueSchema)
      .describe(
        "Mapping of Pinterest user_data parameters to event values, applied to every event. Keys must be the user_data parameter names of Pinterest's Conversions API, such as em and ph; any other key is left out. Pinterest takes each hashed key as a list, so map it with set (like { em: { set: ['user.email'] }, ph: { set: ['user.phone'] } })",
      )
      .optional(),
    partner_name: z
      .string()
      .describe('Third-party partner name for attribution (like ss-walkeros)')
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
