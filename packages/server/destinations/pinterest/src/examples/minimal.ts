import type { Flow } from '@walkeros/core';

/**
 * The settings Pinterest needs to deliver: the access token, read from the
 * environment, and the ad account ID. Pinterest refuses event names it does
 * not define, so the mapping sends page views as page_visit and orders as
 * checkout, with the walkerOS user id as external_id, and skips the rest.
 */
export const minimal: Flow.MinimalExample = {
  settings: { accessToken: 's3cr3t', adAccountId: '123456789' },
  secrets: { accessToken: 'PINTEREST_ACCESS_TOKEN' },
  config: {
    consent: { marketing: true },
    mapping: {
      '*': { '*': { ignore: true } },
      page: {
        view: {
          name: 'page_visit',
          data: {
            map: { user_data: { map: { external_id: { set: ['user.id'] } } } },
          },
        },
      },
      order: {
        complete: {
          name: 'checkout',
          data: {
            map: {
              custom_data: { map: { order_id: 'data.id' } },
              user_data: { map: { external_id: { set: ['user.id'] } } },
            },
          },
        },
      },
    },
  },
};
