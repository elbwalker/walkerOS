import { z } from '@walkeros/core/dev';

// One or more site IDs, comma-separated, no whitespace
const domainRegex = /^[^\s,]+(,[^\s,]+)*$/;

export const SettingsSchema = z
  .object({
    domain: z
      .string()
      .regex(
        domainRegex,
        'Must be a site ID, or several site IDs separated by commas',
      )
      .describe(
        'The site ID from your Publytics tracking code, the value of its data-domain attribute (like example.com/AbC123). Separate several sites with commas to send each event to all of them. Required when loadScript is true',
      )
      .optional(),
  })
  .strict();

export type Settings = z.infer<typeof SettingsSchema>;
