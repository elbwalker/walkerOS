import { z } from '@walkeros/core/dev';

export const SettingsSchema = z
  .object({
    apiKey: z
      .string()
      .regex(/^\d+$/, 'Must be a numeric Pinterest Tag ID')
      .min(6)
      .describe(
        'Your Pinterest Tag ID (numeric string, e.g. "2612345678901"). Found in Pinterest Ads Manager under Conversions → Pinterest Tag. Passed to pintrk("load", tagId).',
      ),
    pageview: z
      .boolean()
      .describe(
        'Call pintrk("page") once in init, as Pinterest\'s base code does. Default true. Set false to leave the call out.',
      )
      .optional(),
    loadOptions: z
      .object({
        fp_cookie: z
          .boolean()
          .optional()
          .describe(
            "false deletes and stops the tag's first-party cookies. Default: unset, Pinterest's default.",
          ),
        fp_localStorage: z
          .boolean()
          .optional()
          .describe(
            "false deletes and stops the tag's first-party localStorage. Default: unset, Pinterest's default.",
          ),
      })
      .strict()
      .optional()
      .describe(
        'The tag\'s first-party switches, passed as pintrk("load", tagId, loadOptions).',
      ),
    ldp: z
      .object({
        st: z
          .string()
          .optional()
          .describe('The state, SHA-256 hashed, as Pinterest documents it.'),
        country: z
          .string()
          .optional()
          .describe('The country, SHA-256 hashed, as Pinterest documents it.'),
      })
      .strict()
      .optional()
      .describe(
        'Limited Data Processing: set with pintrk("set", { opt_out_type: "LDP", st, country }) after load and before the page call, so every later call carries it.',
      ),
    identify: z
      .unknown()
      .describe(
        'walkerOS mapping value resolving to enhanced matching fields: { em?: string, external_id?: string }. The Pinterest tag takes em plain (it hashes it with SHA-256 in the browser) or already hashed. Resolved on each event and sent with pintrk("set", data) when it changes; init calls pintrk("load", tagId) without it. A value that stops resolving stays in the tag, and one ERROR line names it.',
      )
      .optional(),
  })
  .strict();

export type Settings = z.infer<typeof SettingsSchema>;
