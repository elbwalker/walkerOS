import { schemas, z } from '@walkeros/core/dev';
import { normalizers, userDataKeys } from '../hash';
import { ApiVersionSchema, EventIdSchema } from './primitives';

const InputSchema = z.union([
  schemas.MappingSchemas.ValueSchema,
  z.literal(false),
]);

export const SettingsSchema = z
  .object({
    pixelId: z
      .string()
      .min(1)
      .describe('X Pixel ID used in the Conversions API endpoint URL'),
    eventId: EventIdSchema.describe(
      'Default pre-registered conversion event ID (like tw-xxxxx-xxxxx)',
    ),
    consumerKey: z
      .string()
      .min(1)
      .describe('OAuth 1.0a API Key (Consumer Key) for X Ads API'),
    consumerSecret: z
      .string()
      .min(1)
      .describe('OAuth 1.0a API Key Secret (Consumer Secret)'),
    accessToken: z.string().min(1).describe('OAuth 1.0a User Access Token'),
    accessTokenSecret: z
      .string()
      .min(1)
      .describe('OAuth 1.0a User Access Token Secret'),
    apiVersion: ApiVersionSchema.describe(
      'X Ads API version number (like "12")',
    ).optional(),
    ...schemas.createHashSettingsSchema(Object.keys(normalizers)).shape,
    url: schemas.SecureUrlSchema.describe(
      'Custom base URL for the X Conversions API, ending in / (like https://ads-api.x.com/)',
    ).optional(),
    user_data: z
      .partialRecord(z.enum(userDataKeys), schemas.MappingSchemas.ValueSchema)
      .describe(
        "Mapping of X identifiers to event values, applied to every event: email and phone are hashed, the phone in E.164 (defaults: user.email and user.phone; a mapping that names the key replaces its default, also when it resolves to nothing), twclid, ip_address and user_agent sent as mapped; any other key is left out (like { email: 'user.email', twclid: 'context.twclid' })",
      )
      .optional(),
    ip: InputSchema.describe(
      'Client IP, sent as the ip_address identifier. Resolves against { ingest, event }. Default: ["ingest.ip", "event.user.ip"]. false switches it off. A mapping that names user_data.ip_address replaces the default, also when it resolves to nothing.',
    ).optional(),
    userAgent: InputSchema.describe(
      'Client user agent, sent as the user_agent identifier. Resolves against { ingest, event }. Default: ["ingest.userAgent", "event.user.userAgent"]. false switches it off. A mapping that names user_data.user_agent replaces the default, also when it resolves to nothing.',
    ).optional(),
  })
  .strict();

export type Settings = z.infer<typeof SettingsSchema>;
