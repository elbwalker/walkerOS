import { schemas, z } from '@walkeros/core/dev';
import { normalizers, userDataKeys } from '../hash';
import { ApiVersionSchema } from './primitives';

export const SettingsSchema = z
  .object({
    accessToken: z
      .string()
      .min(1)
      .describe(
        'LinkedIn OAuth 2.0 Bearer token for Conversions API authentication (like AQX...)',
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
    url: z
      .string()
      .url()
      .describe(
        'Custom URL for the LinkedIn Conversions API, ending in / (like https://api.linkedin.com/rest/)',
      )
      .optional(),
    user_data: z
      .partialRecord(z.enum(userDataKeys), schemas.MappingSchemas.ValueSchema)
      .describe(
        "Mapping of LinkedIn user data to event values, applied to every event: email is hashed, li_fat_id, firstName, lastName, title, companyName and countryCode sent as mapped; any other key is left out (like { email: 'user.email', li_fat_id: 'context.li_fat_id' })",
      )
      .optional(),
  })
  .strict();

export type Settings = z.infer<typeof SettingsSchema>;
