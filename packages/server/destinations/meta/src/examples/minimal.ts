import type { Flow } from '@walkeros/core';

/**
 * The settings the Conversions API needs to deliver: the access token, read
 * from the environment, and the Pixel ID. The mapping sends page views as
 * PageView and orders as Purchase, with the walkerOS user id as external_id.
 */
export const minimal: Flow.MinimalExample = {
  settings: { accessToken: 's3cr3t', pixelId: '1234567890' },
  secrets: { accessToken: 'META_ACCESS_TOKEN' },
  config: {
    consent: { marketing: true },
    mapping: {
      page: {
        view: {
          name: 'PageView',
          data: { map: { user_data: { map: { external_id: 'user.id' } } } },
        },
      },
      order: {
        complete: {
          name: 'Purchase',
          data: {
            map: {
              custom_data: {
                map: {
                  value: 'data.value',
                  currency: 'data.currency',
                  order_id: 'data.id',
                },
              },
              user_data: { map: { external_id: 'user.id' } },
            },
          },
        },
      },
    },
  },
};
