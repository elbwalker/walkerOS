import type { Flow, WalkerOS } from '@walkeros/core';
import { createEvent, getEvent } from '@walkeros/core';
import type { Settings } from '../types';

/**
 * Pinterest Conversions API step examples.
 *
 * At push time, the destination calls
 * `env.sendServer(endpoint, JSON.stringify(body), { headers })` where
 * `endpoint = ${settings.url}ad_accounts/${settings.adAccountId}/events`
 * and `body = { data: [hashedServerEvent] }`.
 *
 * Test fixture pins `accessToken = 's3cr3t'` and `adAccountId = '123456789'`,
 * so every endpoint resolves to:
 *   https://api.pinterest.com/v5/ad_accounts/123456789/events
 *
 * Body is emitted with keys in insertion order from push.ts:
 *   1. event_name
 *   2. event_id
 *   3. event_time (unix seconds; `Math.round(event.timestamp / 1000)`)
 *   4. action_source (default 'web')
 *   5. Pinterest's other event fields from mapping.data
 *   6. user_data (hashed per Pinterest's PII requirements)
 *   7. custom_data (only when mapping sets custom_data)
 *   8. event_source_url (the page URL, when action_source is 'web' and none is
 *      mapped)
 *
 * The `options` argument carries the Authorization header.
 */
const ENDPOINT = 'https://api.pinterest.com/v5/ad_accounts/123456789/events';
const OPTIONS = {
  headers: { Authorization: 'Bearer s3cr3t' },
};

export const checkout: Flow.StepExample = {
  title: 'Checkout',
  description:
    'A completed order is sent to the Pinterest Conversions API as a checkout event with value, currency, and contents.',
  in: getEvent('order complete', {
    id: 'a1b2c3d4e5f60001',
    timestamp: 1700000900000,
    data: { id: 'ORD-300', value: 249.99, currency: 'EUR' },
    nested: [
      {
        entity: 'product',
        data: {
          id: 'SKU-A1',
          name: 'Everyday Ruck Snack',
          price: '129.99',
          quantity: 2,
        },
      },
    ],
    user: { id: 'user-123', device: 'device-456' },
    source: {
      type: 'browser',
      platform: 'web',
      url: 'https://shop.example.com',
    },
  }),
  mapping: {
    name: 'checkout',
    data: {
      map: {
        custom_data: {
          map: {
            // Pinterest takes the value as a string.
            value: {
              fn: (event: unknown) =>
                typeof event === 'object' &&
                event !== null &&
                'data' in event &&
                typeof event.data === 'object' &&
                event.data !== null &&
                'value' in event.data
                  ? String(event.data.value)
                  : undefined,
            },
            currency: { key: 'data.currency', value: 'EUR' },
            order_id: 'data.id',
            num_items: {
              fn: (event: unknown) =>
                (event as WalkerOS.Event).nested.filter(
                  (item) => item.entity === 'product',
                ).length,
            },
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
                    item_name: 'data.name',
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
            event_name: 'checkout',
            event_id: 'a1b2c3d4e5f60001',
            event_time: 1700000900,
            action_source: 'web',
            user_data: {},
            custom_data: {
              value: '249.99',
              currency: 'EUR',
              order_id: 'ORD-300',
              num_items: 1,
              contents: [
                {
                  id: 'SKU-A1',
                  item_name: 'Everyday Ruck Snack',
                  item_price: '129.99',
                  quantity: 2,
                },
              ],
            },
            event_source_url: 'https://shop.example.com',
          },
        ],
      }),
      OPTIONS,
    ],
  ],
};

export const addToCart: Flow.StepExample = {
  title: 'Add to cart',
  description:
    'A product add is sent to Pinterest as an add_to_cart conversion with the added item details.',
  in: getEvent('product add', {
    id: 'a1b2c3d4e5f60002',
    timestamp: 1700000901000,
    data: {
      id: 'SKU-B2',
      name: 'Cool Cap',
      price: '42.00',
      quantity: 1,
      currency: 'EUR',
    },
    user: { id: 'user-456' },
    source: {
      type: 'browser',
      platform: 'web',
      url: 'https://shop.example.com/products',
    },
  }),
  mapping: {
    name: 'add_to_cart',
    data: {
      map: {
        custom_data: {
          map: {
            value: 'data.price',
            currency: { value: 'EUR' },
            contents: {
              set: [
                {
                  map: {
                    id: 'data.id',
                    item_name: 'data.name',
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
            event_name: 'add_to_cart',
            event_id: 'a1b2c3d4e5f60002',
            event_time: 1700000901,
            action_source: 'web',
            user_data: {},
            custom_data: {
              value: '42.00',
              currency: 'EUR',
              contents: [
                {
                  id: 'SKU-B2',
                  item_name: 'Cool Cap',
                  item_price: '42.00',
                  quantity: 1,
                },
              ],
            },
            event_source_url: 'https://shop.example.com/products',
          },
        ],
      }),
      OPTIONS,
    ],
  ],
};

export const pageVisit: Flow.StepExample = {
  title: 'Page visit',
  description:
    'A page view is sent to Pinterest as a page_visit conversion with the source URL.',
  in: getEvent('page view', {
    id: 'a1b2c3d4e5f60003',
    timestamp: 1700000902000,
    user: { id: 'user-789' },
    source: {
      type: 'browser',
      platform: 'web',
      url: 'https://www.example.com/docs/',
    },
  }),
  mapping: {
    name: 'page_visit',
  },
  out: [
    [
      'sendServer',
      ENDPOINT,
      JSON.stringify({
        data: [
          {
            event_name: 'page_visit',
            event_id: 'a1b2c3d4e5f60003',
            event_time: 1700000902,
            action_source: 'web',
            user_data: {},
            event_source_url: 'https://www.example.com/docs/',
          },
        ],
      }),
      OPTIONS,
    ],
  ],
};

export const search: Flow.StepExample = {
  title: 'Search',
  description:
    'A search submit event is forwarded to Pinterest as a search conversion with the query in custom data.',
  in: createEvent({
    id: 'a1b2c3d4e5f60004',
    timestamp: 1700000903000,
    name: 'search submit',
    data: { term: 'walkerOS destinations' },
    user: { id: 'user-101' },
    source: {
      type: 'browser',
      platform: 'web',
      url: 'https://www.example.com/search',
    },
  }),
  mapping: {
    name: 'search',
    data: {
      map: {
        custom_data: {
          map: {
            search_string: 'data.term',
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
            event_name: 'search',
            event_id: 'a1b2c3d4e5f60004',
            event_time: 1700000903,
            action_source: 'web',
            user_data: {},
            custom_data: {
              search_string: 'walkerOS destinations',
            },
            event_source_url: 'https://www.example.com/search',
          },
        ],
      }),
      OPTIONS,
    ],
  ],
};

export const signup: Flow.StepExample = {
  title: 'Signup',
  description:
    'A user signup is sent to Pinterest as a signup conversion with the hashed email and external id.',
  in: createEvent({
    id: 'a1b2c3d4e5f60005',
    timestamp: 1700000904000,
    name: 'user signup',
    data: { method: 'email' },
    user: { id: 'new-user-1', email: 'new@example.com' },
    source: {
      type: 'browser',
      platform: 'web',
      url: 'https://www.example.com/register',
    },
  }),
  mapping: {
    name: 'signup',
    data: {
      map: {
        user_data: {
          map: {
            em: { set: ['user.email'] },
            external_id: { set: ['user.id'] },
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
            event_name: 'signup',
            event_id: 'a1b2c3d4e5f60005',
            event_time: 1700000904,
            action_source: 'web',
            user_data: {
              // sha256('new@example.com')
              em: [
                'f0030501023327437b06e5c6f87df7871b8e704ae608d1d0b7b24fdd2a06c716',
              ],
              // sha256('new-user-1')
              external_id: [
                'b45cf5f6ebc2c6974ea3bd9fab19f8cc3a7cf63054727a9fcd22f1fda97d6dde',
              ],
            },
            event_source_url: 'https://www.example.com/register',
          },
        ],
      }),
      OPTIONS,
    ],
  ],
};

/** A silent rule sends nothing to Pinterest. */
export const silentRule: Flow.StepExample = {
  public: false,
  description: 'A rule with silent: true sends no request to Pinterest.',
  in: getEvent('page view', {
    id: 'a1b2c3d4e5f60006',
    timestamp: 1700000905000,
  }),
  mapping: { silent: true },
  out: [],
};

/** Pinterest rejects the event in an HTTP 200 body. */
export const rejectedEvent: Flow.StepExample = {
  public: false,
  description:
    'Pinterest answers HTTP 200 and reports the event as failed: the push fails with transport, not retryable, and the event goes to the DLQ.',
  in: getEvent('page view', {
    id: 'a1b2c3d4e5f60007',
    timestamp: 1700000906000,
  }),
  respond: {
    status: 200,
    body: {
      num_events_received: 1,
      num_events_processed: 0,
      events: [{ status: 'failed', error_message: 'Invalid event_time' }],
    },
  },
  outcome: { status: 'failed', code: 'transport', retryable: false },
};

/** Pinterest's answer while test is on: the live answer, nothing recorded. */
export const testModeAnswer: Flow.StepExample<Partial<Settings>> = {
  public: false,
  title: 'Test mode',
  description:
    'With test on, the request goes to the events URL with ?test=true; Pinterest answers as it does live and records nothing. The push counts as done.',
  settings: { test: true },
  in: pageVisit.in,
  mapping: pageVisit.mapping,
  respond: {
    status: 200,
    body: {
      num_events_received: 1,
      num_events_processed: 1,
      events: [
        { status: 'processed', error_message: null, warning_message: null },
      ],
    },
  },
  out: [
    [
      'sendServer',
      `${ENDPOINT}?test=true`,
      JSON.stringify({
        data: [
          {
            event_name: 'page_visit',
            event_id: 'a1b2c3d4e5f60003',
            event_time: 1700000902,
            action_source: 'web',
            user_data: {},
            event_source_url: 'https://www.example.com/docs/',
          },
        ],
      }),
      OPTIONS,
    ],
  ],
};
