import { z } from '@walkeros/core/dev';

// A hostname: up to 253 characters, labels of 1 to 63, no hyphen at an edge
const hostname =
  '(?=[^,]{1,253}(?:,|$))(?!-)[A-Za-z0-9-]{1,63}(?<!-)(?:\\.[A-Za-z0-9-]{1,63}(?<!-))*';
const hostnameRegex = new RegExp(`^${hostname}(?:,${hostname})*$`);

export const SettingsSchema = z
  .object({
    domain: z
      .string()
      .regex(
        hostnameRegex,
        'Must be one or more hostnames, separated by commas',
      )
      .describe(
        'The domain of your site as registered in Plausible (like example.com); for several dashboards, their domains separated by commas (like example.com,example.org). Required when loadScript is true',
      )
      .optional(),
  })
  .strict();

export type Settings = z.infer<typeof SettingsSchema>;
