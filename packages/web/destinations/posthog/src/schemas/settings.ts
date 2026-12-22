import { z } from '@walkeros/core/dev';

export const SettingsSchema = z
  .object({
    apiKey: z
      .string()
      .min(1)
      .describe(
        'Your PostHog project API key (starts with "phc_"). Find it in your PostHog project settings under "Project API Key" (like phc_a1b2c3d4e5f6789012345678abcdef12).',
      ),
    instanceName: z
      .string()
      .min(1)
      .describe(
        'Name of the posthog-js instance this destination runs on. Unset, it runs on the primary instance. A page runs one setup per instance, so a second PostHog project needs its own instanceName (like project2).',
      )
      .optional(),
    api_host: z
      .string()
      .describe(
        'PostHog API host. Defaults to https://us.i.posthog.com. Use https://eu.i.posthog.com for the EU region.',
      )
      .optional(),
    ui_host: z
      .string()
      .describe(
        'URL of the PostHog UI host, used by toolbar and replay player. Default: null.',
      )
      .optional(),
    persistence: z
      .enum([
        'localStorage+cookie',
        'cookie',
        'localStorage',
        'sessionStorage',
        'memory',
      ])
      .describe(
        'Where to persist user identity. Default: "localStorage+cookie".',
      )
      .optional(),
    person_profiles: z
      .enum(['always', 'never', 'identified_only'])
      .describe(
        'When to create person profiles. "identified_only" (default) creates profiles only after identify() is called.',
      )
      .optional(),
    autocapture: z
      .boolean()
      .describe(
        "Enable PostHog's autocapture of clicks, form submits, and pageviews. Default: false (walkerOS sources handle capture).",
      )
      .optional(),
    capture_pageview: z
      .union([z.boolean(), z.literal('history_change')])
      .describe(
        'Whether PostHog should auto-capture pageview events. Default: false (walkerOS sources handle this).',
      )
      .optional(),
    capture_pageleave: z
      .union([z.boolean(), z.literal('if_capture_pageview')])
      .describe(
        'Whether PostHog should auto-capture pageleave events. Default: false.',
      )
      .optional(),
    capture_heatmaps: z
      .boolean()
      .describe(
        'Enable heatmap data capture. Default: unset, which follows the heatmaps setting of the PostHog project.',
      )
      .optional(),
    capture_exceptions: z
      .boolean()
      .describe(
        'Enable automatic exception capture. Default: unset, which follows the exception autocapture setting of the PostHog project.',
      )
      .optional(),
    disable_surveys: z
      .boolean()
      .describe('Disable PostHog surveys. Default: false.')
      .optional(),
    disable_session_recording: z
      .boolean()
      .describe('Disable session recording. Default: false.')
      .optional(),
    advanced_disable_flags: z
      .boolean()
      .describe('Disable feature flag loading. Default: false.')
      .optional(),
    cookieless_mode: z
      .enum(['always', 'on_reject'])
      .describe(
        '"always" never uses cookies/localStorage. "on_reject" falls back to cookieless when consent is rejected; it needs a consent call, which the destination makes from config.consent or, ungated, from optIn.',
      )
      .optional(),
    optIn: z
      .record(z.string(), z.boolean())
      .describe(
        'walkerOS consent an ungated destination carries to posthog.opt_in_capturing and opt_out_capturing, as cookieless_mode "on_reject" needs (like { analytics: true }). config.consent wins.',
      )
      .optional(),
    debug: z
      .boolean()
      .describe('Enable PostHog SDK debug logging. Default: false.')
      .optional(),
    session_recording: z
      .unknown()
      .describe(
        'Session Replay options (SessionRecordingOptions). Masking, blocking, sampling. See PostHog docs for full list.',
      )
      .optional(),
    bootstrap: z
      .unknown()
      .describe(
        'SSR bootstrap data. { distinctID?, featureFlags? } pre-populates identity and flag values to avoid first-render flicker.',
      )
      .optional(),
    identify: z
      .unknown()
      .describe(
        'walkerOS mapping value resolving to an identity object. Keys: distinctId, $set, $set_once. Resolved on every push: posthog.identify fires when distinctId changes, and on every push while $set or $set_once are present. Once distinctId stops resolving, posthog.reset() releases the id set earlier.',
      )
      .optional(),
    group: z
      .unknown()
      .describe(
        'walkerOS mapping value resolving to a group object. Keys: type, key, properties. Resolved on every push: posthog.group fires when type or key changes, and on every push while properties are present.',
      )
      .optional(),
  })
  // Pass-through settings are loose: every other posthog-js config key
  // (respect_dnt, ...) is forwarded to init() as given.
  .loose();

export type Settings = z.infer<typeof SettingsSchema>;
