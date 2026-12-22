import { schemas, z } from '@walkeros/core/dev';

const { ValueSchema } = schemas;

export const CustomDimensionsSchema = z.record(
  z.string().regex(/^\d+$/, 'Dimension keys are bare numeric ids like "1"'),
  ValueSchema,
);

export const SettingsSchema = z
  .object({
    appId: z
      .string()
      .min(1)
      .describe(
        'ID of the Piwik PRO site (like XXX-XXX-XXX-XXX-XXX). Required when loadScript is true, without effect otherwise (one WARN at init)',
      )
      .optional(),
    url: z
      .string()
      .url()
      .describe(
        'URL of your Piwik PRO account, normalized to one trailing slash (like https://your_account_name.piwik.pro/). Required when loadScript is true, without effect otherwise (one WARN at init)',
      )
      .optional(),
    linkTracking: z
      .boolean()
      .default(true)
      .describe(
        'Automatic outlink and download tracking, enabled right after the first hit this destination sends. Default: true',
      ),
    identified: z
      .union([z.boolean(), z.record(z.string(), z.boolean())])
      .describe(
        'Identified or anonymous tracking. true (default) identifies every hit, false switches the tracker to anonymous mode at init, without cookies and without reading the device (disableCookies, deleteCookies, setUserIsAnonymous, setSessionIdStrictPrivacyMode). A consent object like { marketing: true } identifies only while that consent is granted, switching at the consent change: enableCookies, setSessionIdStrictPrivacyMode(false) and deanonymizeUser on a grant. With a consent object, also set require: ["consent"] on the destination, so it starts once the consent state is known and a returning visitor who granted keeps the cookies; this needs a CMP source or a walker consent command on every page, or the destination never starts. Do not repeat these states in config.consent: a destination needs only one of its config.consent states granted, so next to another state the repeated one lets events through on its own, and as the only state it queues every event until granted, so no anonymous hit is sent.',
      )
      .optional(),
    sessionIdStrictPrivacyMode: z
      .boolean()
      .describe(
        'true keeps Piwik PRO strict privacy mode on for every hit: the tracker reads no device data such as screen resolution and browser plugins. While the tracker is anonymous (see identified) it is always on. Default: false, so identified hits read them.',
      )
      .optional(),
    customDimensions: CustomDimensionsSchema.describe(
      'Custom dimensions applied to every hit, keyed by bare dimension id (like { "1": "data.size" }). Rule-level customDimensions win per key.',
    ).optional(),
  })
  .strict();
