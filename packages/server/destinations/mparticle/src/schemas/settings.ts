import { schemas, z } from '@walkeros/core/dev';
import { USER_IDENTITY_KEYS } from '../batch';
import { EnvironmentSchema, PodSchema } from './primitives';

export const SettingsSchema = z
  .object({
    apiKey: z
      .string()
      .min(1)
      .describe(
        'mParticle input feed API key from the mParticle dashboard (Setup > Inputs > Feeds).',
      ),
    apiSecret: z
      .string()
      .min(1)
      .describe(
        'mParticle input feed API secret paired with apiKey. Used for HTTP Basic auth.',
      ),
    pod: PodSchema.describe(
      "mParticle data pod selecting the regional endpoint. Default: 'us1'.",
    ).optional(),
    environment: EnvironmentSchema.describe(
      "Environment the batch targets; development is mParticle's test path. Default: 'production'. While development: mParticle records these events as development data",
    ).optional(),
    userIdentities: z
      .partialRecord(
        z.enum(USER_IDENTITY_KEYS),
        schemas.MappingSchemas.ValueSchema,
      )
      .describe(
        "Mapping that resolves to user_identities per batch. Keys are mParticle's identity types (like customer_id, email; any other key is left out); values are walkerOS mapping values. Default: { customer_id: 'user.id' } while neither this setting nor the rule's userIdentities is set; {} sends no identity.",
      )
      .optional(),
    userAttributes: z
      .unknown()
      .describe(
        'Mapping value that resolves to the user_attributes object placed on the batch.',
      )
      .optional(),
    deviceId: z
      .union([schemas.MappingSchemas.ValueSchema, z.literal(false)])
      .describe(
        "Mapping value resolving to the batch's mp_deviceid, a UUID in mParticle's schema. Default: user.device as a UUID (the first 32 hex of its sha256; a UUID is sent as it is), so an anonymous visitor keeps one profile. A mapped value is sent as resolved. false sends none.",
      )
      .optional(),
    ip: z
      .unknown()
      .describe(
        "Mapping value resolving to the batch's ip, against { ingest, event } (like 'ingest.ip'). Default: none.",
      )
      .optional(),
    sourceRequestId: z
      .unknown()
      .describe(
        'Mapping value resolving to the source_request_id for the batch, unique per event: mParticle drops a repeat for 30 to 60 days. Default: event.id.',
      )
      .optional(),
  })
  .strict();

export type Settings = z.infer<typeof SettingsSchema>;
