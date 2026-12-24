import { z, ClickIdEntrySchema } from '@walkeros/core/dev';
import { Const } from '@walkeros/core';

// Values sourced from core so a rename fails typecheck
const StorageTypeEnum = z.enum([
  Const.Utils.Storage.Local,
  Const.Utils.Storage.Session,
  Const.Utils.Storage.Cookie,
]);

/**
 * Session source settings schema
 */
export const SettingsSchema = z.object({
  storage: z
    .boolean()
    .default(false)
    .describe('Enable persistent storage for session/device IDs')
    .optional(),

  consent: z
    .union([z.string(), z.array(z.string())])
    .describe('Consent key(s) required to enable storage mode')
    .optional(),

  length: z
    .number()
    .default(30)
    .describe('Session timeout in minutes')
    .optional(),

  pulse: z
    .boolean()
    .default(false)
    .describe(
      'Refresh an existing stored session on each run without counting the run or starting a session',
    )
    .optional(),

  sessionKey: z
    .string()
    .default('elbSessionId')
    .describe('Storage key for session ID')
    .optional(),

  sessionStorage: StorageTypeEnum.default('local')
    .describe('Storage type for session')
    .optional(),

  deviceKey: z
    .string()
    .default('elbDeviceId')
    .describe('Storage key for device ID')
    .optional(),

  deviceStorage: StorageTypeEnum.default('local')
    .describe('Storage type for device')
    .optional(),

  deviceAge: z
    .number()
    .default(30)
    .describe('Days the device ID lives after the last visit')
    .optional(),

  domain: z
    .string()
    .describe(
      "Cookie domain for session and device IDs, e.g. 'example.com' to share across subdomains (cookie storage only)",
    )
    .optional(),

  // Note: Using z.any() because z.custom() cannot be converted to JSON Schema
  // TypeScript types provide compile-time safety; runtime accepts function or false
  cb: z
    .any()
    .describe('Custom session callback function or false to disable')
    .optional(),

  clickIds: z
    .array(ClickIdEntrySchema)
    .describe(
      'Custom click-ID registry. Entries with a `param` matching a default override the platform name in place; new params append to the end of the priority list.',
    )
    .optional(),

  parameters: z
    .record(z.string(), z.string())
    .describe(
      'Additional URL parameters to capture: parameter name to the session data property it is stored as, e.g. { "ref": "referral" }',
    )
    .optional(),
});

export type Settings = z.infer<typeof SettingsSchema>;
