import type { Flow, WalkerOS } from '@walkeros/core';
import { createEvent, getEvent } from '@walkeros/core';
import type { Settings } from '../types';

/**
 * Reddit Conversions API step examples.
 *
 * At push time, the destination calls
 * `env.sendServer(endpoint, JSON.stringify(body), options)` where
 * `endpoint = ${settings.url}${settings.pixelId}` and
 * `body = { test_mode?, events: [hashedServerEvent] }`.
 *
 * Test fixture pins `pixelId = 'a2_abcdef123456'` and the default url, so
 * every endpoint resolves to:
 *   https://ads-api.reddit.com/api/v2.0/conversions/events/a2_abcdef123456
 *
 * The serverEvent keys are assembled in this order (insertion order matters
 * for `JSON.stringify` string equality):
 *   1. event_at (ISO timestamp)
 *   2. event_at_ms
 *   3. event_type ({ tracking_type, custom_event_name? })
 *   4. action_source (only when set), and a mapped event_at, event_at_ms or
 *      event_type in its place above
 *   5. user (hashed - email, external_id, ip_address, phone_number, idfa,
 *      aaid; user_agent as is)
 *   6. event_metadata (conversion_id first, then merged metadata)
 *   7. click_id (only when mapped)
 *
 * `options` carries the Authorization: Bearer <accessToken> header.
 */
const ENDPOINT =
  'https://ads-api.reddit.com/api/v2.0/conversions/events/a2_abcdef123456';
const OPTIONS = {
  headers: { Authorization: 'Bearer s3cr3t' },
};

export const purchase: Flow.StepExample = {
  title: 'Purchase',
  description:
    'A completed order is sent to the Reddit Conversions API as a Purchase event with order id, value, currency, and items.',
  in: getEvent('order complete', {
    id: 'ev-1700000900',
    timestamp: 1700000900000,
    data: { id: 'ORD-300', value: 249.99, currency: 'EUR' },
    nested: [
      {
        entity: 'product',
        data: {
          id: 'SKU-A1',
          name: 'Everyday Ruck Snack',
          category: 'bags',
          price: '129.99',
          quantity: 2,
        },
      },
    ],
    user: { id: 'user-123', device: 'device-456' },
    source: { type: 'express', platform: 'server' },
  }),
  mapping: {
    name: 'Purchase',
    data: {
      map: {
        event_metadata: {
          map: {
            conversion_id: 'data.id',
            value_decimal: 'data.value',
            currency: { key: 'data.currency', value: 'EUR' },
            item_count: {
              fn: (event: unknown) =>
                (event as WalkerOS.Event).nested.filter(
                  (item) => item.entity === 'product',
                ).length,
            },
            products: {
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
                    name: 'data.name',
                    category: { key: 'data.category', value: 'uncategorized' },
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
        events: [
          {
            event_at: '2023-11-14T22:28:20.000Z',
            event_at_ms: 1700000900000,
            event_type: { tracking_type: 'Purchase' },
            user: {},
            event_metadata: {
              conversion_id: 'ORD-300',
              value_decimal: 249.99,
              currency: 'EUR',
              item_count: 1,
              products: [
                {
                  id: 'SKU-A1',
                  name: 'Everyday Ruck Snack',
                  category: 'bags',
                },
              ],
            },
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
    'A product add is sent to Reddit as an AddToCart conversion with value and product details.',
  in: getEvent('product add', {
    id: 'ev-1700000901',
    timestamp: 1700000901000,
    data: {
      id: 'SKU-B2',
      name: 'Cool Cap',
      category: 'hats',
      price: 42,
      quantity: 1,
      currency: 'EUR',
    },
    user: { id: 'user-456' },
    source: { type: 'express', platform: 'server' },
  }),
  mapping: {
    name: 'AddToCart',
    data: {
      map: {
        event_metadata: {
          map: {
            value_decimal: 'data.price',
            currency: { value: 'EUR' },
            item_count: { value: 1 },
            products: {
              set: [
                {
                  map: {
                    id: 'data.id',
                    name: 'data.name',
                    category: { key: 'data.category', value: 'uncategorized' },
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
        events: [
          {
            event_at: '2023-11-14T22:28:21.000Z',
            event_at_ms: 1700000901000,
            event_type: { tracking_type: 'AddToCart' },
            user: {},
            event_metadata: {
              conversion_id: 'ev-1700000901',
              value_decimal: 42,
              currency: 'EUR',
              item_count: 1,
              products: [{ id: 'SKU-B2', name: 'Cool Cap', category: 'hats' }],
            },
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
    'A page view is sent to Reddit as a PageVisit conversion used for retargeting audiences.',
  in: getEvent('page view', {
    id: 'ev-1700000902',
    timestamp: 1700000902000,
    user: { id: 'user-789' },
    source: { type: 'express', platform: 'server' },
  }),
  mapping: {
    name: 'PageVisit',
  },
  out: [
    [
      'sendServer',
      ENDPOINT,
      JSON.stringify({
        events: [
          {
            event_at: '2023-11-14T22:28:22.000Z',
            event_at_ms: 1700000902000,
            event_type: { tracking_type: 'PageVisit' },
            user: {},
            event_metadata: { conversion_id: 'ev-1700000902' },
          },
        ],
      }),
      OPTIONS,
    ],
  ],
};

export const lead: Flow.StepExample = {
  title: 'Lead',
  description:
    'A form submission is sent to Reddit as a Lead conversion with the canonicalized, SHA-256 hashed email, the hashed external id and client IP, and the user agent as is.',
  in: createEvent({
    name: 'form submit',
    id: 'ev-1700000903',
    timestamp: 1700000903000,
    data: { id: 'contact-form', name: 'contact' },
    user: {
      id: 'user-lead-1',
      email: ' Lead.Name+Promo@Example.com ',
      ip: '203.0.113.7',
      userAgent: 'Mozilla/5.0 test',
    },
    source: { type: 'express', platform: 'server' },
  }),
  mapping: {
    name: 'Lead',
    data: {
      map: {
        user: {
          map: {
            email: 'user.email',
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
        events: [
          {
            event_at: '2023-11-14T22:28:23.000Z',
            event_at_ms: 1700000903000,
            event_type: { tracking_type: 'Lead' },
            user: {
              // sha256('203.0.113.7')
              ip_address:
                'fec52565aa0cf18f57d7cf5b3ac728503b8992d2d6f7d46da1d1201090902b02',
              user_agent: 'Mozilla/5.0 test',
              // sha256('leadname@example.com')
              email:
                '49e79e3f3d5d698b7d27becdac07a5e4814a0258bec0cc9a508761972c536dd5',
              // sha256('user-lead-1')
              external_id:
                'ee818eebb052cf288ffeeb2e09ee35c9946e1a7f53a959cb3ef06d5d4adb78e8',
            },
            event_metadata: { conversion_id: 'ev-1700000903' },
          },
        ],
      }),
      OPTIONS,
    ],
  ],
};

export const signUp: Flow.StepExample = {
  title: 'Sign up',
  description:
    'A user signup is sent to Reddit as a SignUp conversion with hashed user identifiers, the phone number in E.164.',
  in: createEvent({
    name: 'user signup',
    id: 'ev-1700000904',
    timestamp: 1700000904000,
    data: { method: 'email' },
    user: {
      id: 'new-user-1',
      email: 'new@example.com',
      phone: '+1 (555) 444-1234',
    },
    source: { type: 'express', platform: 'server' },
  }),
  mapping: {
    name: 'SignUp',
    data: {
      map: {
        user: {
          map: {
            email: 'user.email',
            external_id: 'user.id',
            phone_number: 'user.phone',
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
        events: [
          {
            event_at: '2023-11-14T22:28:24.000Z',
            event_at_ms: 1700000904000,
            event_type: { tracking_type: 'SignUp' },
            user: {
              // sha256('new@example.com')
              email:
                'f0030501023327437b06e5c6f87df7871b8e704ae608d1d0b7b24fdd2a06c716',
              // sha256('new-user-1')
              external_id:
                'b45cf5f6ebc2c6974ea3bd9fab19f8cc3a7cf63054727a9fcd22f1fda97d6dde',
              // sha256('+15554441234')
              phone_number:
                'e5b124c58580eb16bd959b8d0cac12b12c952e2ceae0203d416cff94f10b994a',
            },
            event_metadata: { conversion_id: 'ev-1700000904' },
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
    'A search submit is sent to Reddit as a Search conversion with an item count in event_metadata.',
  in: createEvent({
    name: 'search submit',
    id: 'ev-1700000905',
    timestamp: 1700000905000,
    data: { term: 'walkerOS destinations' },
    user: { id: 'user-101' },
    source: { type: 'express', platform: 'server' },
  }),
  mapping: {
    name: 'Search',
    data: {
      map: {
        event_metadata: {
          map: {
            item_count: { value: 1 },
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
        events: [
          {
            event_at: '2023-11-14T22:28:25.000Z',
            event_at_ms: 1700000905000,
            event_type: { tracking_type: 'Search' },
            user: {},
            event_metadata: {
              conversion_id: 'ev-1700000905',
              item_count: 1,
            },
          },
        ],
      }),
      OPTIONS,
    ],
  ],
};

/** A silent rule sends nothing to Reddit. */
export const silentRule: Flow.StepExample = {
  public: false,
  description: 'A rule with silent: true sends no request to Reddit.',
  in: getEvent('page view', { timestamp: 1700000990000 }),
  mapping: { silent: true },
  out: [],
};

/** Reddit answers HTTP 200 but processed none of the events. */
export const notProcessed: Flow.StepExample = {
  public: false,
  description:
    'Reddit answers HTTP 200 with a count of 0 processed events: the push fails with transport, not retryable, and the event goes to the DLQ.',
  in: getEvent('page view', { timestamp: 1700000991000 }),
  respond: {
    status: 200,
    body: { message: 'Successfully processed 0 conversion events.' },
  },
  outcome: { status: 'failed', code: 'transport', retryable: false },
};

/** Reddit's answer while test_mode is on: validated, not processed. */
export const testModeAnswer: Flow.StepExample<Partial<Settings>> = {
  public: false,
  title: 'Test mode',
  description:
    'With test_mode on, the request carries test_mode: true; Reddit answers that it validated the event and did not process it. The push counts as done, and nothing is posted to the account.',
  settings: { test_mode: true },
  in: pageVisit.in,
  mapping: pageVisit.mapping,
  respond: {
    status: 200,
    body: {
      message:
        'In test mode. 1 conversion events were validated but not processed.',
    },
  },
  out: [
    [
      'sendServer',
      ENDPOINT,
      JSON.stringify({
        test_mode: true,
        events: [
          {
            event_at: '2023-11-14T22:28:22.000Z',
            event_at_ms: 1700000902000,
            event_type: { tracking_type: 'PageVisit' },
            user: {},
            event_metadata: { conversion_id: 'ev-1700000902' },
          },
        ],
      }),
      OPTIONS,
    ],
  ],
};
