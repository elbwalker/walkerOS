import { schemas, z } from '@walkeros/core/dev';
import { normalizers } from '../hash';
import { ActionSourceSchema } from './primitives';

const InputSchema = z.union([
  schemas.MappingSchemas.ValueSchema,
  z.literal(false),
]);

export const SettingsSchema = z
  .object({
    apiKey: z
      .string()
      .min(1)
      .describe(
        'Gravity API key from Settings > Organization (owner or admin), sent as Bearer token (like grv_...)',
      ),
    action_source: ActionSourceSchema.describe(
      'Where the conversion happened: website, app, email, phone_call, chat, physical_store, system_generated, pixel or other. Default: website. A mapped action_source wins (like phone_call)',
    ).optional(),
    ...schemas.createHashSettingsSchema(Object.keys(normalizers)).shape,
    test_event_code: z
      .string()
      .describe(
        'Test event code from Events Manager > Set up tracking, sent at the top level of every request (like TEST123). Test mode while set: Gravity validates these events and stores none',
      )
      .optional(),
    url: schemas.SecureUrlSchema.describe(
      'Endpoint (like https://api.trygravity.com/gateway/events)',
    ).optional(),
    ip: InputSchema.describe(
      'Client IP, sent as user_data.client_ip_address. Resolves against { ingest, event }. Default: ["ingest.ip", "event.user.ip"]. false switches it off. A mapping that names ip_address replaces the default, also when it resolves to nothing.',
    ).optional(),
    userAgent: InputSchema.describe(
      'Client user agent, sent as user_data.client_user_agent. Resolves against { ingest, event }. Default: ["ingest.userAgent", "event.user.userAgent"]. false switches it off. A mapping that names user_agent replaces the default, also when it resolves to nothing.',
    ).optional(),
  })
  .strict();

export type Settings = z.infer<typeof SettingsSchema>;
