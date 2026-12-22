import type { Flow } from '@walkeros/core';

/**
 * The settings Bing Ads needs to deliver: the access token, read from the
 * environment, and the UET tag ID. Microsoft needs an identifier besides the
 * IP, so the mapping sends the walkerOS device id as anonymousId, with page
 * views as pageLoad events and orders as purchase.
 */
export const minimal: Flow.MinimalExample = {
  settings: { accessToken: 's3cr3t', tagId: 'UET-12345' },
  secrets: { accessToken: 'BING_ACCESS_TOKEN' },
  config: {
    consent: { marketing: true },
    mapping: {
      page: {
        view: {
          settings: { eventType: 'pageLoad' },
          data: { map: { userData: { map: { anonymousId: 'user.device' } } } },
        },
      },
      order: {
        complete: {
          name: 'purchase',
          data: {
            map: {
              customData: {
                map: {
                  value: 'data.value',
                  currency: 'data.currency',
                  transactionId: 'data.id',
                },
              },
              userData: { map: { anonymousId: 'user.device' } },
            },
          },
        },
      },
    },
  },
};
