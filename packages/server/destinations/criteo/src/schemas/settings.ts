import { schemas, z } from '@walkeros/core/dev';
import { normalizers, userDataKeys } from '../hash';

const InputSchema = z.union([
  schemas.MappingSchemas.ValueSchema,
  z.literal(false),
]);

export const SettingsSchema = z
  .object({
    partnerId: z
      .string()
      .min(1)
      .describe('Criteo Partner ID (numeric string, provided by Criteo)'),
    callerId: z
      .string()
      .min(1)
      .describe('Caller ID for user mapping (provided by Criteo)'),
    siteType: z
      .enum(['d', 'm', 't'])
      .describe(
        "Site type sent for every visitor: d (desktop), m (mobile web), t (tablet). Default: read from each visitor's user agent, d without one",
      )
      .optional(),
    url: z
      .string()
      .url()
      .describe(
        'Custom Events API endpoint (default https://widget.criteo.com/m/event?version=s2s_v0)',
      )
      .optional(),
    user_data: z
      .partialRecord(z.enum(userDataKeys), schemas.MappingSchemas.ValueSchema)
      .describe(
        "Mapping of Criteo identity fields to event values, applied to every event: email is hashed, mapped_user_id, retailer_visitor_id, ip and user_agent sent as mapped; any other key is left out. mapped_user_id is the GUM ID your GUM call returns, never your user ID (like { email: 'user.email', mapped_user_id: 'globals.criteo_gum_id' })",
      )
      .optional(),
    ...schemas.createHashSettingsSchema(Object.keys(normalizers)).shape,
    ip: InputSchema.describe(
      'Client IP, sent as ip. Resolves against { ingest, event }. Default: ["ingest.ip", "event.user.ip"]. false switches it off. A mapping that names user_data.ip replaces the default, also when it resolves to nothing.',
    ).optional(),
    userAgent: InputSchema.describe(
      'Client user agent, sent as user_agent. Resolves against { ingest, event }. Default: ["ingest.userAgent", "event.user.userAgent"]. false switches it off. A mapping that names user_data.user_agent replaces the default, also when it resolves to nothing.',
    ).optional(),
  })
  .strict();

export type Settings = z.infer<typeof SettingsSchema>;
