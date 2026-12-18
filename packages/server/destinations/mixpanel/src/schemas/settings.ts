import { z } from '@walkeros/core/dev';

export const SettingsSchema = z
  .object({
    apiKey: z
      .string()
      .min(1)
      .describe(
        'Your Mixpanel project token. Find it in Project Settings > Access Keys. Passed as the first argument to Mixpanel.init().',
      ),
    secret: z
      .string()
      .describe(
        '/import basic auth: the project token or the Project Secret (retired 2027-03-03). Required when useImport is true. Once set, the SDK sends it with every request.',
      )
      .optional(),
    host: z
      .string()
      .describe(
        "Mixpanel API host. Default: 'api.mixpanel.com' (US). A project with EU or India data residency needs 'api-eu.mixpanel.com' or 'api-in.mixpanel.com': Mixpanel ingests nothing such a project gets on another host.",
      )
      .optional(),
    protocol: z
      .string()
      .describe("Protocol for API requests. Default: 'https'.")
      .optional(),
    keepAlive: z
      .boolean()
      .describe('Reuse HTTP connections. Default: true.')
      .optional(),
    geolocate: z
      .boolean()
      .describe(
        'Parse IP for geolocation. Default: false. Server IP caveat: all users map to server location unless $ip is overridden.',
      )
      .optional(),
    debug: z
      .boolean()
      .describe('Enable SDK debug logging. Default: false.')
      .optional(),
    verbose: z
      .boolean()
      .describe(
        "Ask Mixpanel for its JSON answer (verbose=1), so a request it refuses fails the push and is not retried. Default: true. Off, Mixpanel's /track answers 1 to a wrong token or region and the push counts as done.",
      )
      .optional(),
    test: z
      .boolean()
      .describe(
        "Sends the SDK's test=1 with every request, a parameter Mixpanel's reference does not list. Default: false. While on: Mixpanel records these events in the project like any other",
      )
      .optional(),
    useImport: z
      .boolean()
      .describe(
        'Use /import endpoint instead of /track. Accepts events of any age (no 5-day limit). Requires secret for authentication.',
      )
      .optional(),
    identify: z
      .unknown()
      .describe(
        "walkerOS mapping value resolving to { distinctId, alias? }. distinctId is passed as distinct_id on every SDK call, as resolved (a value of another type than string with one WARN). Default: none; without identify (here or in the rule) every track and import carries $device_id from user.device and $user_id from user.id, and Mixpanel derives distinct_id from them (Simplified ID Merge). With no id at all, distinct_id is '', as Mixpanel prescribes for an event without a user.",
      )
      .optional(),
    group: z
      .unknown()
      .describe(
        'walkerOS mapping value resolving to { key, id } for every event: the group key and id are added as a track() property. A rule settings.group replaces it. A key or id of another type than string is sent as resolved, with one WARN.',
      )
      .optional(),
  })
  .strict();

export type Settings = z.infer<typeof SettingsSchema>;
