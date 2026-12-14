import type { Flow } from '@walkeros/core';

/** The settings A7s Analytics needs to deliver: the site key, with the privacy script loaded by the destination once analytics consent is granted. */
export const minimal: Flow.MinimalExample = {
  settings: { siteKey: 'site_example123' },
  config: { loadScript: true, consent: { analytics: true } },
};
