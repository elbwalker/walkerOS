import type { Flow } from '@walkeros/core';

/** The settings Piano Analytics needs to deliver: the site ID and the collection domain, with the SDK loaded by the destination and the page view sent as Piano's page.display. */
export const minimal: Flow.MinimalExample = {
  settings: { site: 123456789, collectDomain: 'https://example.pa-cd.com' },
  config: {
    loadScript: true,
    consent: { analytics: true },
    mapping: {
      page: {
        view: { name: 'page.display', data: { map: { page: 'data.title' } } },
      },
    },
  },
};
