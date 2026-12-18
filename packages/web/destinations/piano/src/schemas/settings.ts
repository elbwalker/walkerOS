import { z } from '@walkeros/core/dev';

export const SettingsSchema = z
  .object({
    site: z
      .number()
      .describe(
        'Piano Analytics site id (numeric), from your collection settings',
      ),
    collectDomain: z
      .string()
      .describe('Collection domain endpoint, like https://xxxxxxx.pa-cd.com'),
    options: z
      .record(z.string(), z.unknown())
      .describe(
        "Piano configuration options (like privacyDefaultMode or cookieDomain). With loadScript they go into the script's data-config, read when the SDK starts; the first push also passes them to setConfigurations. Without loadScript, keys read only at the SDK start belong in window._pac before the SDK loads.",
      )
      .optional(),
  })
  .strict();

export type Settings = z.infer<typeof SettingsSchema>;
