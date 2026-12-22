import { z } from '@walkeros/core/dev';

const ConsentAction = z.enum(['capture', 'consent']);

export const SettingsSchema = z
  .object({
    orgId: z
      .string()
      .min(1)
      .describe(
        'Your FullStory organization ID (e.g. "o-XXXXXX-na1"). Find it in FullStory under Settings > General.',
      ),
    host: z
      .string()
      .describe('Recording server host for proxy support.')
      .optional(),
    script: z.string().describe('Custom script CDN host domain.').optional(),
    cookieDomain: z
      .string()
      .describe('Override cookie domain for cross-subdomain tracking.')
      .optional(),
    debug: z
      .boolean()
      .describe('Enable browser console debug logging.')
      .optional(),
    devMode: z
      .boolean()
      .describe('Disable recording entirely for development environments.')
      .optional(),
    startCaptureManually: z
      .boolean()
      .describe(
        'Delay capture until FullStory("start") is called. The SDK script still loads at init. Capture starts when config.consent or a "capture" key of settings.consent is granted; without either nothing calls start, and init warns. With FullStory already on the page, the hold is applied by shutdown.',
      )
      .optional(),
    namespace: z
      .string()
      .describe('Global FS identifier override (default: "FS").')
      .optional(),
    recordCrossDomainIFrames: z
      .boolean()
      .describe('Enable cross-domain iframe recording.')
      .optional(),
    identify: z
      .unknown()
      .describe(
        'Destination-level identity mapping. Resolves to { uid, properties? } for FullStory setIdentity, sent once per person: an unchanged identity is not sent again, and when the uid stops resolving (a logout) the browser is released with setIdentity({ anonymous: true }).',
      )
      .optional(),
    consent: z
      .record(z.string(), z.union([ConsentAction, z.array(ConsentAction)]))
      .describe(
        'Translation table from walkerOS consent keys to FullStory consent actions, applied on top of config.consent, whose revocation always stops capture. "capture" controls start/shutdown (recording on/off). "consent" controls the setIdentity({ consent }) flag. A key takes one action or both. Example: { "analytics": ["capture", "consent"] }.',
      )
      .optional(),
  })
  .strict();

export type Settings = z.infer<typeof SettingsSchema>;
