import { schemas, z } from '@walkeros/core/dev';
import { EVENT_LOCATION_KEYS } from '../constants';
import { normalizers } from '../hash';
import {
  ConsentModeSchema,
  DestinationSchema,
  EventSourceSchema,
} from './primitives';

const InputSchema = z.union([
  schemas.MappingSchemas.ValueSchema,
  z.literal(false),
]);

const LocationSchema = z
  .object(
    Object.fromEntries(
      EVENT_LOCATION_KEYS.map((key) => [
        key,
        schemas.MappingSchemas.ValueSchema.optional(),
      ]),
    ),
  )
  .strict();

/**
 * Service account credentials schema
 */
const CredentialsSchema = z.object({
  client_email: z.string().email().describe('Service account email'),
  private_key: z
    .string()
    .min(1)
    .describe('Service account private key (PEM format)'),
});

export const SettingsSchema = z
  .object({
    credentials: CredentialsSchema.optional().describe(
      'Service account credentials (client_email + private_key). Prefer config.credentials; set here, they are used and the destination logs a WARN line.',
    ),
    keyFilename: z
      .string()
      .optional()
      .describe('Absolute path to a service account JSON file'),
    scopes: z
      .array(z.string())
      .optional()
      .describe(
        'OAuth scopes for Data Manager API. Defaults to datamanager scope.',
      ),
    destinations: z
      .array(DestinationSchema)
      .min(1)
      .max(10)
      .describe(
        'Destination accounts and conversion actions (max 10); every event goes to every entry',
      ),
    eventSource: EventSourceSchema.optional()
      .default('WEB')
      .describe(
        'Event source for all events. Defaults to WEB. Values: WEB, APP, IN_STORE, PHONE, MESSAGE, OTHER',
      ),
    validateOnly: z
      .boolean()
      .describe(
        'Sends validateOnly: true with every request (like true). Test mode while on: Google validates these requests and ingests nothing',
      )
      .optional(),
    url: schemas.SecureUrlSchema.describe(
      'Override API endpoint for testing (like https://datamanager.googleapis.com/v1)',
    ).optional(),
    como: ConsentModeSchema.describe(
      "Ad consent per event, as on the gtag destination: true or unset for the default map (marketing to ad_user_data and ad_personalization), an object of walkerOS consent keys to consent mode parameters (like { ads: ['ad_user_data', 'ad_personalization'] }), or false to send none. A field is CONSENT_GRANTED only when every key mapped to it is granted, otherwise CONSENT_DENIED. A mapped adUserData or adPersonalization boolean wins",
    ).optional(),
    userData: z
      .record(z.string(), z.unknown())
      .describe(
        "Guided helper: User data mapping for all events (like { email: 'user.email', phone: 'user.phone' })",
      )
      .optional(),
    ...schemas.createHashSettingsSchema(Object.keys(normalizers)).shape,
    userId: z
      .any()
      .describe(
        'First-party user ID. Default with a Google Analytics entry: user.id. A set value is sent as resolved; false sends none',
      )
      .optional(),
    clientId: z
      .any()
      .describe(
        "Google Analytics client ID. Default with a Google Analytics entry, unless an appInstanceId is sent: user.device in Google's two-number form (SHA-256, see the docs). A set value, like the Google tag's client ID, is sent as resolved; false sends none",
      )
      .optional(),
    appInstanceId: z
      .any()
      .describe(
        "Guided helper: GA4 app instance ID (Firebase) for all events (like 'user.appInstanceId')",
      )
      .optional(),
    sessionAttributes: z
      .any()
      .describe(
        "Guided helper: Privacy-safe attribution for all events (like 'context.sessionAttributes')",
      )
      .optional(),
    location: LocationSchema.describe(
      "Google's event location fields, each resolved against { ingest, event } (like { regionCode: 'ingest.country' }). No default",
    ).optional(),
    ip: InputSchema.describe(
      'Client IP, sent as eventDeviceInfo.ipAddress. Resolves against { ingest, event }. Filled by default only when an entry is GOOGLE_ADS, from ["ingest.ip", "event.user.ip"]; a Google Analytics-only step sends none unless this is set or ipAddress is mapped. false switches it off. A mapping that names ipAddress replaces the default, also when it resolves to nothing.',
    ).optional(),
    userAgent: InputSchema.describe(
      'Client user agent, sent as eventDeviceInfo.userAgent. Resolves against { ingest, event }. Filled by default only when an entry is GOOGLE_ADS, from ["ingest.userAgent", "event.user.userAgent"]; a Google Analytics-only step sends none unless this is set or userAgent is mapped. false switches it off. A mapping that names userAgent replaces the default, also when it resolves to nothing.',
    ).optional(),
  })
  .strict();

export type Settings = z.infer<typeof SettingsSchema>;
