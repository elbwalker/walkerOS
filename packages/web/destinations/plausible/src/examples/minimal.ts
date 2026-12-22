import type { Flow } from '@walkeros/core';

/** The settings Plausible needs to deliver: the site domain, with the Plausible script loaded by the destination and the page view counted as Plausible's pageview. */
export const minimal: Flow.MinimalExample = {
  settings: { domain: 'example.com' },
  config: {
    loadScript: true,
    consent: { analytics: true },
    mapping: { page: { view: { name: 'pageview' } } },
  },
};
