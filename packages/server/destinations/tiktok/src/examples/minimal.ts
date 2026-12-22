import type { Flow } from '@walkeros/core';

/**
 * The settings TikTok needs to deliver: the access token, read from the
 * environment, and the pixel code. The mapping sends orders as Purchase with
 * their value, currency and ID, and the walkerOS user id as external_id, and
 * skips the rest.
 */
export const minimal: Flow.MinimalExample = {
  settings: { accessToken: 's3cr3t', pixelCode: 'PIXEL_CODE' },
  secrets: { accessToken: 'TIKTOK_ACCESS_TOKEN' },
  config: {
    consent: { marketing: true },
    mapping: {
      '*': { '*': { ignore: true } },
      order: {
        complete: {
          name: 'Purchase',
          data: {
            map: {
              value: 'data.value',
              currency: 'data.currency',
              order_id: 'data.id',
              user_data: { map: { external_id: 'user.id' } },
            },
          },
        },
      },
    },
  },
};
