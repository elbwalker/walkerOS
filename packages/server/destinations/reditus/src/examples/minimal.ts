import type { Flow } from '@walkeros/core';

/**
 * The settings Reditus needs to deliver: the API token, read from the
 * environment. Reditus takes no event names, so only a mapped event is
 * sent: a user signup as a conversion, with your customer id, the
 * affiliate slug from the partner link and the gr_id from the Reditus cookie.
 */
export const minimal: Flow.MinimalExample = {
  settings: { apiKey: 's3cr3t' },
  secrets: { apiKey: 'REDITUS_API_KEY' },
  config: {
    consent: { marketing: true },
    mapping: {
      user: {
        signup: {
          data: {
            map: {
              uid: 'user.id',
              affiliate_slug: 'data.affiliate',
              gr_id: 'data.gr_id',
            },
          },
        },
      },
    },
  },
};
