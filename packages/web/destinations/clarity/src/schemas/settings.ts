import { z } from '@walkeros/core/dev';

export const SettingsSchema = z
  .object({
    apiKey: z
      .string()
      .min(1)
      .describe(
        'Your Microsoft Clarity project ID. Find it in your Clarity dashboard under Settings → Setup.',
      ),
    consent: z
      .record(z.string(), z.enum(['analytics_Storage', 'ad_Storage']))
      .describe(
        'Translation table from walkerOS consent keys to Clarity ConsentV2 categories. Example: { "analytics": "analytics_Storage", "marketing": "ad_Storage" }. A category is granted only when every walkerOS key mapped to it is granted. Without it, the consent the destination requires (config.consent) decides: a grant grants analytics_Storage only, a revocation denies both categories. Clarity grants ad_Storage itself where its Consent Mode is off and follows Google Consent Mode on the page, so map a key to ad_Storage to keep it denied.',
      )
      .optional(),
    identify: z
      .unknown()
      .describe(
        'walkerOS mapping value resolving to positional arguments for Clarity.identify(). Keys: customId (required), customSessionId?, customPageId?, friendlyName?.',
      )
      .optional(),
  })
  .strict();

export type Settings = z.infer<typeof SettingsSchema>;
