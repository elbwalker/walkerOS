import { z } from '@walkeros/core/dev';

// One or more site IDs (up to 10), comma-separated, no whitespace
const domainRegex = /^[^\s,]+(,[^\s,]+){0,9}$/;

export const SettingsSchema = z
  .object({
    domain: z
      .string()
      .regex(
        domainRegex,
        'Must be a site ID, or up to 10 site IDs separated by commas',
      )
      .describe(
        'The site ID from your Publytics tracking code, the value of its data-domain attribute (like example.com/AbC123). Separate several sites with commas to send each event to all of them. Required when loadScript is true',
      )
      .optional(),
  })
  .strict();

export type Settings = z.infer<typeof SettingsSchema>;
