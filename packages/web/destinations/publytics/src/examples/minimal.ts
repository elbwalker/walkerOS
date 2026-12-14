import type { Flow } from '@walkeros/core';

/** The settings Publytics needs to deliver: the site ID, with the Publytics script loaded by the destination once analytics consent is granted. */
export const minimal: Flow.MinimalExample = {
  settings: { domain: 'example.com/AbC123' },
  config: { loadScript: true, consent: { analytics: true } },
};
