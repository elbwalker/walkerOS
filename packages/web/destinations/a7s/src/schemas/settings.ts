import { z } from '@walkeros/core/dev';

const siteKeyRegex = /^\S+$/;
const urlOrPathRegex = /^(?:\/|https?:\/\/)\S+$/;
const beforeSendRegex = /^[a-zA-Z_$][\w$]{0,63}$/;

export const SettingsSchema = z
  .object({
    siteKey: z
      .string()
      .regex(siteKeyRegex, 'Must be a non-empty site key without whitespace')
      .describe(
        'The A7s Analytics site key (data-site attribute). Required when loadScript is true',
      )
      .optional(),
    scriptUrl: z
      .string()
      .regex(
        urlOrPathRegex,
        'Must be a root-relative path starting with / or an http(s) URL',
      )
      .describe(
        'Override the tracker script URL (defaults to https://a7s.ai/js/a7s-privacy.js), for example a first-party proxy path like /js/a7s-privacy.js or https://a7s.ai/js/a7s.js',
      )
      .optional(),
    urlPrivacy: z
      .enum(['standard', 'strict'])
      .describe(
        'URL filtering mode for privacy scripts (data-url-privacy). Defaults to "standard" when loading a *-privacy.js script',
      )
      .optional(),
    api: z
      .string()
      .regex(
        urlOrPathRegex,
        'Must be a root-relative path starting with / or an http(s) URL',
      )
      .describe(
        'Custom event collection endpoint (data-api), for example /api/event when using a first-party proxy',
      )
      .optional(),
    cookieless: z
      .boolean()
      .describe(
        'When true, adds data-cookieless so the script stores nothing in localStorage (use together with the site Cookieless setting)',
      )
      .optional(),
    referrer: z
      .enum(['origin', 'none'])
      .describe(
        'Referrer mode for privacy scripts in standard mode (data-referrer): "origin" or "none"',
      )
      .optional(),
    utmAllowlist: z
      .string()
      .describe(
        'Comma-separated subset of UTM parameters to keep (data-utm-allowlist). An empty string strips all UTM parameters',
      )
      .optional(),
    maskPaths: z
      .string()
      .min(1)
      .describe(
        'Comma-separated route mask patterns with placeholders (data-mask-paths), such as /orders/:id,/users/:name',
      )
      .optional(),
    beforeSend: z
      .string()
      .regex(
        beforeSendRegex,
        'Must be a valid global function name without dots or parentheses',
      )
      .describe(
        'Name of a synchronous global function on window (data-before-send) that filters or cancels events before delivery',
      )
      .optional(),
    debug: z
      .boolean()
      .describe(
        'When true, adds data-debug so the script also sends from localhost and logs delivery status to the console',
      )
      .optional(),
  })
  .strict()
  .meta({
    id: 'A7sSettings',
    title: 'DestinationA7s.Settings',
    description: 'Settings for the A7s Analytics (A7s.ai) web destination.',
  });

export type Settings = z.infer<typeof SettingsSchema>;
