import type { Flow } from '@walkeros/core';

/**
 * The Pixel ID, with Reddit's script loaded by the destination once marketing
 * consent is granted. The mapping sends the walkerOS events that have a Reddit
 * standard event under its name, a lead with the visitor's email, and an order
 * with the order id by which Reddit counts it once. The server destination
 * takes the same rules.
 */
export const minimal: Flow.MinimalExample = {
  settings: { pixelId: 'a2_abcdef123456' },
  config: {
    loadScript: true,
    consent: { marketing: true },
    mapping: {
      page: { view: { name: 'PageVisit' } },
      product: {
        view: { name: 'ViewContent' },
        add: { name: 'AddToCart' },
        wishlist: { name: 'AddToWishlist' },
      },
      search: { submit: { name: 'Search' } },
      user: { signup: { name: 'SignUp' } },
      form: {
        submit: {
          name: 'Lead',
          data: { map: { user: { map: { email: 'data.email' } } } },
        },
      },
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
            },
          },
        },
      },
    },
  },
};
