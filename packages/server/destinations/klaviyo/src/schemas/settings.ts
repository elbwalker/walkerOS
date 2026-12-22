import { z } from '@walkeros/core/dev';

export const SettingsSchema = z
  .object({
    apiKey: z
      .string()
      .min(1)
      .describe(
        'Klaviyo private API key. Starts with pk_. Find it under Settings > API Keys in your Klaviyo account.',
      ),
    email: z
      .string()
      .describe(
        'walkerOS mapping value path to resolve email from each event (like user.email).',
      )
      .optional(),
    phoneNumber: z
      .string()
      .describe(
        'walkerOS mapping value path to resolve phone number in E.164 format from each event.',
      )
      .optional(),
    externalId: z
      .string()
      .describe(
        'walkerOS mapping value path to resolve external ID from each event (like user.id). Sent only when set: Klaviyo never merges a profile that has only an external ID with the profile of the same person by email.',
      )
      .optional(),
    identify: z
      .unknown()
      .describe(
        'Destination-level identity mapping. Resolves to profile attributes { firstName?, lastName?, organization?, locale?, title?, image?, location?, properties? }. Fires createOrUpdateProfile() on the first push of a profile and re-fires when its values change.',
      )
      .optional(),
    currency: z
      .string()
      .length(3)
      .describe(
        'ISO 4217 currency code of revenue events whose rule resolves no currency (like USD, EUR). Sets valueCurrency on Klaviyo events.',
      )
      .optional(),
    uniqueId: z
      .unknown()
      .describe(
        'Destination-level dedup key mapping. Resolves to the event uniqueId (unique_id on the wire) and defaults to the walkerOS event id. Rule-level mapping.uniqueId overrides it per event.',
      )
      .optional(),
  })
  .strict();

export type Settings = z.infer<typeof SettingsSchema>;
