import type { Flow } from '@walkeros/core';

/**
 * The settings Snapchat needs to deliver: the access token, read from the
 * environment, and the pixel ID. Snapchat refuses event names it does not
 * define, so the mapping sends page views as PAGE_VIEW and orders as
 * PURCHASE, with the walkerOS user id as external_id, and skips the rest.
 */
export const minimal: Flow.MinimalExample = {
  settings: { accessToken: 's3cr3t', pixelId: 'YOUR_PIXEL_ID' },
  secrets: { accessToken: 'SNAPCHAT_ACCESS_TOKEN' },
  config: {
    consent: { marketing: true },
    mapping: {
      '*': { '*': { ignore: true } },
      page: {
        view: {
          name: 'PAGE_VIEW',
          data: { map: { user_data: { map: { external_id: 'user.id' } } } },
        },
      },
      order: {
        complete: {
          name: 'PURCHASE',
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
