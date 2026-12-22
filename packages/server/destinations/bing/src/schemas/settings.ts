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
        'Long-lived Bing UET CAPI access token from Microsoft Advertising',
      ),
    tagId: z.string().min(1).describe('Microsoft Advertising UET tag ID'),
    url: schemas.SecureUrlSchema.describe(
      'Custom Bing UET CAPI base URL, ending in / (default https://capi.uet.microsoft.com/v1/)',
    ).optional(),
    ...schemas.createHashSettingsSchema(Object.keys(normalizers)).shape,
    user_data: z
      .partialRecord(z.enum(userDataKeys), schemas.MappingSchemas.ValueSchema)
      .describe(
        "Mapping of Microsoft userData parameters to event values, applied to every event. Keys must be Microsoft's userData names: em and ph are hashed, msclkid, anonymousId, externalId, clientUserAgent, clientIpAddress, idfa and gaid sent as mapped; any other key is left out (like { em: 'user.email' })",
      )
      .optional(),
    dataProvider: z
      .string()
      .describe('Identifier of the data source (default "walkerOS")')
      .optional(),
    continueOnValidationError: z
      .boolean()
      .describe(
        'When true, Microsoft continues to ingest events despite validation errors',
      )
      .optional(),
    ip: InputSchema.describe(
      'Client IP, sent as userData.clientIpAddress. Resolves against { ingest, event }. Default: ["ingest.ip", "event.user.ip"]. false switches it off. A mapping that names userData.clientIpAddress replaces the default, also when it resolves to nothing.',
    ).optional(),
    userAgent: InputSchema.describe(
      'Client user agent, sent as userData.clientUserAgent. Resolves against { ingest, event }. Default: ["ingest.userAgent", "event.user.userAgent"]. false switches it off. A mapping that names userData.clientUserAgent replaces the default, also when it resolves to nothing.',
    ).optional(),
  })
  .strict();

export type Settings = z.infer<typeof SettingsSchema>;
