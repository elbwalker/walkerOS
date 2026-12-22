import { schemas, z } from '@walkeros/core/dev';
import { normalizers, userDataKeys } from '../hash';
import { ApiVersionSchema } from './primitives';

export const SettingsSchema = z
  .object({
    accessToken: z
      .string()
      .min(1)
      .describe(
        'LinkedIn OAuth 2.0 Bearer token for Conversions API authentication (like AQX...). Tokens last 60 days by default: rotate it through the secret store, or pushes fail with 401',
      ),
    conversionRuleId: z
      .string()
      .regex(/^[0-9]+$/, 'Conversion rule ID must contain only digits')
      .describe(
        'Default LinkedIn conversion rule ID from Campaign Manager (like 12345678)',
      ),
    apiVersion: ApiVersionSchema.describe(
      'Linkedin-Version header value in YYYYMM format (like 202604)',
    ).optional(),
    ...schemas.createHashSettingsSchema(Object.keys(normalizers)).shape,
    url: schemas.SecureUrlSchema.describe(
      'Custom URL for the LinkedIn Conversions API, ending in / (like https://api.linkedin.com/rest/)',
    ).optional(),
    user_data: z
      .partialRecord(z.enum(userDataKeys), schemas.MappingSchemas.ValueSchema)
      .describe(
        "Mapping of LinkedIn user data to event values, applied to every event: email is hashed (default: user.email; a mapping that names email replaces it, also when it resolves to nothing), li_fat_id, ip (IPv4), firstName, lastName, title, companyName and countryCode sent as mapped; any other key is left out. LinkedIn needs an email, li_fat_id, ip or both names (like { email: 'user.email', li_fat_id: 'context.li_fat_id' })",
      )
      .optional(),
  })
  .strict();

export type Settings = z.infer<typeof SettingsSchema>;
