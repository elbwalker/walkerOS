import type { Flow } from '@walkeros/core';

/** The settings d8a needs to deliver: the property ID and the collector URL. */
export const minimal: Flow.MinimalExample = {
  settings: {
    property_id: '80e1d6d0-560d-419f-ac2a-fe9281e93386',
    server_container_url:
      'https://global.t.d8a.tech/80e1d6d0-560d-419f-ac2a-fe9281e93386/d/c',
  },
  config: { consent: { analytics: true } },
};
