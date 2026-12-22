import type { Flow } from '@walkeros/core';
import { createEvent, getEvent } from '@walkeros/core';
import type { Settings } from '../types';

/**
 * Snapchat Conversions API step examples.
 *
 * At push time, the destination calls
 * `env.sendServer(url, body, { timeout: config.timeout })` where
 * `url` is `${settings.url}${settings.pixelId}/${path}?access_token=${settings.accessToken}`
 * with `path` = `events` (or `events/validate` when `testMode` is set),
 * and `body` is the JSON-stringified `{ data: [snapchatEvent] }` payload.
 *
 * The test fixture pins `accessToken = 's3cr3t'` and `pixelId = 'p1x3l1d'`,
 * so every endpoint resolves to:
 *   https://tr.snapchat.com/v3/p1x3l1d/events?access_token=s3cr3t
 *
 * Body fields are emitted in the order the destination constructs them
 * (insertion order matters for `JSON.stringify` string equality):
 *   1. event_name
 *   2. event_time (unix seconds; `Math.round(event.timestamp / 1000)`)
 *   3. action_source (default 'WEB')
 *   4. event_id
 *   5. mapped root fields (event_id, event_source_url, app_data, integration,
 *      data_processing_options; a mapped default keeps its place above)
 *   6. user_data (hashed per Snapchat's PII requirements)
 *   7. custom_data (every other mapped key)
 *   8. event_source_url (appended last when action_source === 'WEB' and
 *      none is mapped)
 */
const ENDPOINT =
  'https://tr.snapchat.com/v3/p1x3l1d/events?access_token=s3cr3t';

export const purchase: Flow.StepExample = {
  title: 'Purchase',
  description:
    'A completed order is sent to the Snapchat Conversions API as a PURCHASE with value, currency, and contents.',
  in: getEvent('order complete', {
    id: 'e1f2a3b4c5d60001',
    timestamp: 1700000900000,
    data: { id: 'ORD-300', value: 249.99, currency: 'EUR' },
    nested: [
      {
        entity: 'product',
        data: { id: 'SKU-A1', name: 'Widget Pro', price: 124.99, quantity: 2 },
      },
    ],
    user: { id: 'user-123', device: 'device-456' },
    source: {
      type: 'browser',
      platform: 'web',
      url: 'https://shop.example.com/checkout/complete',
    },
  }),
  mapping: {
    name: 'PURCHASE',
    data: {
      map: {
        custom_data: {
          map: {
            value: 'data.value',
            currency: { key: 'data.currency', value: 'EUR' },
            order_id: 'data.id',
            contents: {
              loop: [
                'nested',
                {
                  condition: (entity: unknown) =>
                    typeof entity === 'object' &&
                    entity !== null &&
                    'entity' in entity &&
                    entity.entity === 'product',
                  map: {
                    id: 'data.id',
                    item_price: 'data.price',
                    quantity: { key: 'data.quantity', value: 1 },
                  },
                },
              ],
            },
          },
        },
        user_data: {
          map: {
            external_id: 'user.id',
          },
        },
      },
    },
  },
  out: [
    [
      'sendServer',
      ENDPOINT,
      JSON.stringify({
        data: [
          {
            event_name: 'PURCHASE',
            event_time: 1700000900,
            action_source: 'WEB',
            event_id: 'e1f2a3b4c5d60001',
            user_data: {
              external_id:
                'fcdec6df4d44dbc637c7c5b58efface52a7f8a88535423430255be0bb89bedd8',
            },
            custom_data: {
              value: 249.99,
              currency: 'EUR',
              order_id: 'ORD-300',
              contents: [{ id: 'SKU-A1', item_price: 124.99, quantity: 2 }],
            },
            event_source_url: 'https://shop.example.com/checkout/complete',
          },
        ],
      }),
      {},
    ],
  ],
};

export const addToCart: Flow.StepExample = {
  title: 'Add to cart',
  description:
    'A product add is sent to Snapchat as an ADD_CART conversion with value and product details.',
  in: getEvent('product add', {
    id: 'e1f2a3b4c5d60002',
    timestamp: 1700000901000,
    data: {
      id: 'SKU-B2',
      name: 'Running Shoes',
      price: 89.99,
      color: 'blue',
      quantity: 1,
      currency: 'EUR',
    },
    nested: [
      {
        entity: 'product',
        data: {
          id: 'SKU-B2',
          name: 'Running Shoes',
          price: 89.99,
          quantity: 1,
        },
      },
    ],
    source: {
      type: 'browser',
      platform: 'web',
      url: 'https://shop.example.com/products/running-shoes',
    },
  }),
  mapping: {
    name: 'ADD_CART',
    data: {
      map: {
        custom_data: {
          map: {
            // Price times quantity, 1 when the event carries none.
            value: {
              fn: (event: unknown): number | undefined => {
                if (typeof event !== 'object' || event === null) return;
                if (!('data' in event)) return;
                const { data } = event;
                if (typeof data !== 'object' || data === null) return;
                if (!('price' in data) || data.price === '') return;
                if (data.price === null || data.price === undefined) return;
                const quantity = 'quantity' in data ? data.quantity : 1;
                const total = Number(data.price) * Number(quantity ?? 1);
                return Number.isFinite(total) ? total : undefined;
              },
            },
            currency: { value: 'EUR' },
            contents: {
              loop: [
                'nested',
                {
                  condition: (entity: unknown) =>
                    typeof entity === 'object' &&
                    entity !== null &&
                    'entity' in entity &&
                    entity.entity === 'product',
                  map: {
                    id: 'data.id',
                    item_price: 'data.price',
                    quantity: { key: 'data.quantity', value: 1 },
                  },
                },
              ],
            },
          },
        },
      },
    },
  },
  out: [
    [
      'sendServer',
      ENDPOINT,
      JSON.stringify({
        data: [
          {
            event_name: 'ADD_CART',
            event_time: 1700000901,
            action_source: 'WEB',
            event_id: 'e1f2a3b4c5d60002',
            user_data: {},
            custom_data: {
              value: 89.99,
              currency: 'EUR',
              contents: [{ id: 'SKU-B2', item_price: 89.99, quantity: 1 }],
            },
            event_source_url: 'https://shop.example.com/products/running-shoes',
          },
        ],
      }),
      {},
    ],
  ],
};

export const pageView: Flow.StepExample = {
  title: 'Page view',
  description:
    'A page view is sent to Snapchat as PAGE_VIEW with the event source URL and no extra custom data.',
  in: getEvent('page view', {
    id: 'e1f2a3b4c5d60003',
    timestamp: 1700000902000,
    source: {
      type: 'browser',
      platform: 'web',
      url: 'https://example.com/docs/',
    },
  }),
  mapping: { name: 'PAGE_VIEW' },
  out: [
    [
      'sendServer',
      ENDPOINT,
      JSON.stringify({
        data: [
          {
            event_name: 'PAGE_VIEW',
            event_time: 1700000902,
            action_source: 'WEB',
            event_id: 'e1f2a3b4c5d60003',
            user_data: {},
            custom_data: {},
            event_source_url: 'https://example.com/docs/',
          },
        ],
      }),
      {},
    ],
  ],
};

export const lead: Flow.StepExample = {
  title: 'Sign up',
  description:
    'A newsletter form submission is sent to Snapchat as a SIGN_UP conversion with a hashed email.',
  in: createEvent({
    name: 'form submit',
    id: 'e1f2a3b4c5d60004',
    timestamp: 1700000903000,
    data: { id: 'newsletter-form', name: 'newsletter' },
    user: { email: 'user@example.com' },
    source: {
      type: 'browser',
      platform: 'web',
      url: 'https://example.com/contact',
    },
  }),
  mapping: {
    name: 'SIGN_UP',
    data: {
      map: {
        user_data: {
          map: {
            em: 'user.email',
          },
        },
        custom_data: {
          map: {
            sign_up_method: { value: 'newsletter' },
          },
        },
      },
    },
  },
  out: [
    [
      'sendServer',
      ENDPOINT,
      JSON.stringify({
        data: [
          {
            event_name: 'SIGN_UP',
            event_time: 1700000903,
            action_source: 'WEB',
            event_id: 'e1f2a3b4c5d60004',
            user_data: {
              // sha256('user@example.com')
              em: 'b4c9a289323b21a01c3e940f150eb9b8c542587f1abfd8f0e1cc1ffc5e475514',
            },
            custom_data: {
              sign_up_method: 'newsletter',
            },
            event_source_url: 'https://example.com/contact',
          },
        ],
      }),
      {},
    ],
  ],
};

/** Two units added: the value is the price times the quantity. */
export const addToCartQuantity: Flow.StepExample = {
  public: false,
  title: 'Add to cart, two units',
  description:
    'Two units of a product are added: ADD_CART carries the price times the quantity as its value.',
  in: getEvent('product add', {
    id: 'e1f2a3b4c5d60005',
    timestamp: 1700000904000,
    data: {
      id: 'SKU-B2',
      name: 'Running Shoes',
      price: 89.99,
      quantity: 2,
      currency: 'EUR',
    },
    nested: [
      {
        entity: 'product',
        data: {
          id: 'SKU-B2',
          name: 'Running Shoes',
          price: 89.99,
          quantity: 2,
        },
      },
    ],
    source: {
      type: 'browser',
      platform: 'web',
      url: 'https://shop.example.com/products/running-shoes',
    },
  }),
  mapping: addToCart.mapping,
  out: [
    [
      'sendServer',
      ENDPOINT,
      JSON.stringify({
        data: [
          {
            event_name: 'ADD_CART',
            event_time: 1700000904,
            action_source: 'WEB',
            event_id: 'e1f2a3b4c5d60005',
            user_data: {},
            custom_data: {
              value: 179.98,
              currency: 'EUR',
              contents: [{ id: 'SKU-B2', item_price: 89.99, quantity: 2 }],
            },
            event_source_url: 'https://shop.example.com/products/running-shoes',
          },
        ],
      }),
      {},
    ],
  ],
};

/** Snap refuses the event inside a 2xx answer. */
export const rejectedEvent: Flow.StepExample = {
  public: false,
  title: 'Refused in a 2xx',
  description:
    "Snap answers a 2xx whose status is INVALID: the push fails with transport, is not retried, and Snap's answer stays on the error.",
  in: pageView.in,
  mapping: pageView.mapping,
  respond: {
    status: 200,
    body: {
      status: 'INVALID',
      test_event: true,
      reason: 'At least one of the events is invalid.',
      event_logs: [
        {
          event: 1,
          status: 'INVALID',
          errors: {
            codes: ['517'],
            error_msgs: [
              "The parameter 'advertiser_tracking_enabled' is required for the event with the action source 'app' (each set to either 0 or 1). Apps should expose an opportunity for users to opt-out of ad tracking, resulting in the setting of the 'advertiser_tracking_enabled' parameter.",
            ],
          },
        },
      ],
    },
  },
  out: pageView.out,
  outcome: { status: 'failed', code: 'transport', retryable: false },
};

/** A silent rule sends nothing to Snapchat. */
export const silentRule: Flow.StepExample = {
  public: false,
  description: 'A rule with silent: true sends no request to Snapchat.',
  in: getEvent('page view', { timestamp: 1700000990000 }),
  mapping: { silent: true },
  out: [],
};

/** Snap's documented answer to an invalid event on /events/validate. */
export const testModeAnswer: Flow.StepExample<Partial<Settings>> = {
  public: false,
  title: 'Refused in test mode',
  description:
    "With testMode on, the request goes to /events/validate; Snap answers an invalid event with 400 INVALID and a code per event, here 517 for an app event without advertiser_tracking_enabled. The push fails with transport, is not retried, and Snap's answer stays on the error.",
  settings: { testMode: true, action_source: 'MOBILE_APP' },
  in: lead.in,
  mapping: lead.mapping,
  respond: {
    status: 400,
    body: {
      status: 'INVALID',
      test_event: true,
      reason: 'At least one of the events is invalid.',
      event_logs: [
        {
          event: 1,
          status: 'INVALID',
          errors: {
            codes: ['517'],
            error_msgs: [
              "The parameter 'advertiser_tracking_enabled' is required for the event with the action source 'app' (each set to either 0 or 1). Apps should expose an opportunity for users to opt-out of ad tracking, resulting in the setting of the 'advertiser_tracking_enabled' parameter.",
            ],
          },
        },
      ],
    },
  },
  out: [
    [
      'sendServer',
      'https://tr.snapchat.com/v3/p1x3l1d/events/validate?access_token=s3cr3t',
      JSON.stringify({
        data: [
          {
            event_name: 'SIGN_UP',
            event_time: 1700000903,
            action_source: 'MOBILE_APP',
            event_id: 'e1f2a3b4c5d60004',
            user_data: {
              // sha256('user@example.com')
              em: 'b4c9a289323b21a01c3e940f150eb9b8c542587f1abfd8f0e1cc1ffc5e475514',
            },
            custom_data: { sign_up_method: 'newsletter' },
          },
        ],
      }),
      {},
    ],
  ],
  outcome: { status: 'failed', code: 'transport', retryable: false },
};
