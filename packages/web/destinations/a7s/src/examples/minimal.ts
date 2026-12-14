import type { Flow } from '@walkeros/core';

/**
 * The settings A7s Analytics needs to deliver: the site key, with the privacy
 * script loaded once analytics consent is granted. The script counts page
 * views itself, so walkerOS page views stay silent.
 */
export const minimal: Flow.MinimalExample = {
  settings: { siteKey: 'site_example123' },
  config: {
    loadScript: true,
    consent: { analytics: true },
    mapping: { page: { view: { silent: true } } },
  },
};
