import type { Flow } from '@walkeros/core';

const user = { map: { external_id: 'user.id' } };

/**
 * The settings Reddit needs to deliver: the access token, read from the
 * environment, and the pixel ID. The mapping sends the walkerOS events that
 * have a Reddit standard event under its name, each with the walkerOS user id
 * as external_id, and orders with their value, currency and order id. By the
 * order id Reddit counts an order once that it also gets from the web
 * destination, or twice after a reload.
 */
export const minimal: Flow.MinimalExample = {
  settings: { accessToken: 's3cr3t', pixelId: 'a2_abcdef123456' },
  secrets: { accessToken: 'REDDIT_ACCESS_TOKEN' },
  config: {
    consent: { marketing: true },
    mapping: {
      page: { view: { name: 'PageVisit', data: { map: { user } } } },
      product: {
        view: { name: 'ViewContent', data: { map: { user } } },
        add: { name: 'AddToCart', data: { map: { user } } },
        wishlist: { name: 'AddToWishlist', data: { map: { user } } },
      },
      search: { submit: { name: 'Search', data: { map: { user } } } },
      order: {
        complete: {
          name: 'Purchase',
          data: {
            map: {
              event_metadata: {
                map: {
                  conversion_id: 'data.id',
                  value_decimal: 'data.value',
                  currency: 'data.currency',
                },
              },
              user,
            },
          },
        },
      },
      form: { submit: { name: 'Lead', data: { map: { user } } } },
      user: { signup: { name: 'SignUp', data: { map: { user } } } },
    },
  },
};
