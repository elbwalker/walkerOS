import type { Flow } from '@walkeros/core';

/**
 * The settings Reddit needs to deliver: the access token, read from the
 * environment, and the pixel ID. The mapping sends page views as PageVisit
 * and orders as Purchase with their value and currency, both with the
 * walkerOS user id as external_id.
 */
export const minimal: Flow.MinimalExample = {
  settings: { accessToken: 's3cr3t', pixelId: 'a2_abcdef123456' },
  secrets: { accessToken: 'REDDIT_ACCESS_TOKEN' },
  config: {
    mapping: {
      page: {
        view: {
          name: 'PageVisit',
          data: { map: { user: { map: { external_id: 'user.id' } } } },
        },
      },
      order: {
        complete: {
          name: 'Purchase',
          data: {
            map: {
              event_metadata: {
                map: { value_decimal: 'data.value', currency: 'data.currency' },
              },
              user: { map: { external_id: 'user.id' } },
            },
          },
        },
      },
    },
  },
};
