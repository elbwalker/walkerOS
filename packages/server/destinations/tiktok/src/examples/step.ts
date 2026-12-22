import type { Flow } from '@walkeros/core';
import { createEvent, getEvent } from '@walkeros/core';
import type { Settings } from '../types';

/**
 * TikTok Events API step examples.
 *
 * At push time, the destination calls
 * `env.sendServer(url, body, { headers })` where `url` is the fixed
 * TikTok Events API endpoint and `body` is the JSON-stringified payload
 * `{ event_source, event_source_id, partner_name, data: [tiktokEvent] }`
 * (Events API 2.0).
 *
 * The test fixture pins `accessToken = 's3cr3t'` and `pixelCode = 'PIXEL_CODE'`.
 *
 * Body fields are emitted in the order the destination constructs them
 * (insertion order matters for `JSON.stringify` string equality):
 *   event_source, event_source_id, partner_name, data[] with { event,
 *   event_time (seconds), event_id, user?, page?, limited_data_use?, ad?,
 *   properties }.
 *
 * User identity fields (`email`, `phone`, `external_id`) are normalized and
 * hashed with SHA-256; `phone_number` is sent as `phone`.
 */
const ENDPOINT = 'https://business-api.tiktok.com/open_api/v1.3/event/track/';
const HEADERS = {
  headers: {
    'Access-Token': 's3cr3t',
    'Content-Type': 'application/json',
  },
};

export const purchase: Flow.StepExample = {
  title: 'Purchase',
  description:
    'A completed order is sent to the TikTok Events API as a Purchase with value, currency, and contents.',
  in: getEvent('order complete', {
    id: 'd1e2f3a4b5c60001',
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
    name: 'Purchase',
    data: {
      map: {
        value: 'data.value',
        currency: { key: 'data.currency', value: 'EUR' },
        order_id: 'data.id',
        content_type: { value: 'product' },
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
                content_id: 'data.id',
                content_name: 'data.name',
                quantity: { key: 'data.quantity', value: 1 },
                price: 'data.price',
              },
            },
          ],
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
        event_source: 'web',
        event_source_id: 'PIXEL_CODE',
        partner_name: 'walkerOS',
        data: [
          {
            event: 'Purchase',
            event_time: 1700000900,
            event_id: 'd1e2f3a4b5c60001',
            user: {
              external_id:
                'fcdec6df4d44dbc637c7c5b58efface52a7f8a88535423430255be0bb89bedd8',
            },
            page: {
              url: 'https://shop.example.com/checkout/complete',
            },
            properties: {
              value: 249.99,
              currency: 'EUR',
              order_id: 'ORD-300',
              content_type: 'product',
              contents: [
                {
                  content_id: 'SKU-A1',
                  content_name: 'Widget Pro',
                  quantity: 2,
                  price: 124.99,
                },
              ],
            },
          },
        ],
      }),
      HEADERS,
    ],
  ],
};

export const addToCart: Flow.StepExample = {
  title: 'Add to cart',
  description:
    'A product add is sent to TikTok as an AddToCart event with value, currency, and product contents.',
  in: getEvent('product add', {
    id: 'd1e2f3a4b5c60002',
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
    name: 'AddToCart',
    data: {
      map: {
        content_type: { value: 'product' },
        value: 'data.price',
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
                content_id: 'data.id',
                content_name: 'data.name',
                quantity: { key: 'data.quantity', value: 1 },
                price: 'data.price',
              },
            },
          ],
        },
      },
    },
  },
  out: [
    [
      'sendServer',
      ENDPOINT,
      JSON.stringify({
        event_source: 'web',
        event_source_id: 'PIXEL_CODE',
        partner_name: 'walkerOS',
        data: [
          {
            event: 'AddToCart',
            event_time: 1700000901,
            event_id: 'd1e2f3a4b5c60002',
            page: {
              url: 'https://shop.example.com/products/running-shoes',
            },
            properties: {
              content_type: 'product',
              value: 89.99,
              currency: 'EUR',
              contents: [
                {
                  content_id: 'SKU-B2',
                  content_name: 'Running Shoes',
                  quantity: 1,
                  price: 89.99,
                },
              ],
            },
          },
        ],
      }),
      HEADERS,
    ],
  ],
};

export const pageView: Flow.StepExample = {
  title: 'Page view',
  description:
    'A page view is sent to TikTok as the custom event page_view, named by its rule, with the source URL in the page context.',
  in: getEvent('page view', {
    id: 'd1e2f3a4b5c60003',
    timestamp: 1700000902000,
    source: {
      type: 'browser',
      platform: 'web',
      url: 'https://example.com/docs/',
    },
  }),
  mapping: { name: 'page_view' },
  out: [
    [
      'sendServer',
      ENDPOINT,
      JSON.stringify({
        event_source: 'web',
        event_source_id: 'PIXEL_CODE',
        partner_name: 'walkerOS',
        data: [
          {
            event: 'page_view',
            event_time: 1700000902,
            event_id: 'd1e2f3a4b5c60003',
            page: {
              url: 'https://example.com/docs/',
            },
            properties: {},
          },
        ],
      }),
      HEADERS,
    ],
  ],
};

export const lead: Flow.StepExample = {
  title: 'Submit form',
  description:
    'A newsletter form submission is sent to TikTok as a SubmitForm event with the normalized and hashed email and phone in user context.',
  in: createEvent({
    name: 'form submit',
    id: 'd1e2f3a4b5c60004',
    timestamp: 1700000903000,
    data: { id: 'newsletter-form', name: 'newsletter' },
    user: { email: ' User@Example.com ', phone: '(+1)2133734253' },
    source: {
      type: 'browser',
      platform: 'web',
      url: 'https://example.com/contact',
    },
  }),
  mapping: {
    name: 'SubmitForm',
    data: {
      map: {
        user_data: {
          map: {
            email: 'user.email',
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
        event_source: 'web',
        event_source_id: 'PIXEL_CODE',
        partner_name: 'walkerOS',
        data: [
          {
            event: 'SubmitForm',
            event_time: 1700000903,
            event_id: 'd1e2f3a4b5c60004',
            user: {
              // sha256('user@example.com')
              email:
                'b4c9a289323b21a01c3e940f150eb9b8c542587f1abfd8f0e1cc1ffc5e475514',
              // sha256('+12133734253')
              phone:
                '9f7ec22d72092cd3c0b58726ed9c2d91b92e51a3f29837508fb2948bb22dd2fd',
            },
            page: {
              url: 'https://example.com/contact',
            },
            properties: {},
          },
        ],
      }),
      HEADERS,
    ],
  ],
};

export const serverPurchase: Flow.StepExample = {
  title: 'Purchase from the server',
  description:
    'An order a backend sends has no page of its own: the mapping supplies the page URL TikTok requires for web events, and the order ID as event_id, which TikTok uses to drop the same purchase sent by the pixel.',
  in: createEvent({
    name: 'order complete',
    id: 'd1e2f3a4b5c60008',
    timestamp: 1700000908000,
    data: {
      id: 'ORD-301',
      total: 99,
      currency: 'EUR',
      url: 'https://shop.example.com/checkout/complete',
    },
    source: { type: 'express', platform: 'server' },
  }),
  mapping: {
    name: 'Purchase',
    data: {
      map: {
        event_id: 'data.id',
        page: { map: { url: 'data.url' } },
        value: 'data.total',
        currency: 'data.currency',
        order_id: 'data.id',
      },
    },
  },
  out: [
    [
      'sendServer',
      ENDPOINT,
      JSON.stringify({
        event_source: 'web',
        event_source_id: 'PIXEL_CODE',
        partner_name: 'walkerOS',
        data: [
          {
            event: 'Purchase',
            event_time: 1700000908,
            event_id: 'ORD-301',
            page: { url: 'https://shop.example.com/checkout/complete' },
            properties: { value: 99, currency: 'EUR', order_id: 'ORD-301' },
          },
        ],
      }),
      HEADERS,
    ],
  ],
};

export const limitedDataUse: Flow.StepExample = {
  title: 'Limited data use',
  description:
    "A page view of a visitor who opted out carries limited_data_use, TikTok's flag for limited processing under US state privacy laws. TikTok needs the visitor's IP address in the event to apply it.",
  in: getEvent('page view', {
    id: 'd1e2f3a4b5c60009',
    timestamp: 1700000909000,
    globals: { ldu: true },
    user: { ip: '203.0.113.7' },
    source: {
      type: 'browser',
      platform: 'web',
      url: 'https://shop.example.com/checkout',
      referrer: 'https://shop.example.com/cart',
    },
  }),
  mapping: {
    name: 'page_view',
    data: { map: { limited_data_use: 'globals.ldu' } },
  },
  out: [
    [
      'sendServer',
      ENDPOINT,
      JSON.stringify({
        event_source: 'web',
        event_source_id: 'PIXEL_CODE',
        partner_name: 'walkerOS',
        data: [
          {
            event: 'page_view',
            event_time: 1700000909,
            event_id: 'd1e2f3a4b5c60009',
            user: { ip: '203.0.113.7' },
            page: {
              url: 'https://shop.example.com/checkout',
              referrer: 'https://shop.example.com/cart',
            },
            limited_data_use: true,
            properties: {},
          },
        ],
      }),
      HEADERS,
    ],
  ],
};

/** A silent rule sends nothing to TikTok. */
export const silentRule: Flow.StepExample = {
  public: false,
  description: 'A rule with silent: true sends no request to TikTok.',
  in: getEvent('page view', {
    id: 'd1e2f3a4b5c60005',
    timestamp: 1700000904000,
  }),
  mapping: { silent: true },
  out: [],
};

/** TikTok rejects the event in an HTTP 200 body. */
export const rejectedEvent: Flow.StepExample = {
  public: false,
  description:
    'TikTok answers HTTP 200 with a non-zero code: the event was rejected, so the push fails with transport, not retryable, and the event goes to the DLQ.',
  in: getEvent('page view', {
    id: 'd1e2f3a4b5c60006',
    timestamp: 1700000905000,
  }),
  respond: {
    status: 200,
    body: { code: 40002, message: 'Invalid value for field event' },
  },
  outcome: { status: 'failed', code: 'transport', retryable: false },
};

/** TikTok is busy: a server error code in the HTTP 200 body. */
export const busy: Flow.StepExample = {
  public: false,
  description:
    'TikTok answers HTTP 200 with a server error code: the push fails with transport, retryable.',
  in: getEvent('page view', {
    id: 'd1e2f3a4b5c60007',
    timestamp: 1700000906000,
  }),
  respond: { status: 200, body: { code: 50000, message: 'System error' } },
  outcome: { status: 'failed', code: 'transport', retryable: true },
};

/** TikTok throttles the call: its rate limit code under HTTP 401. */
export const rateLimited: Flow.StepExample = {
  public: false,
  description:
    'TikTok answers a throttled call with code 40100 under HTTP 401: the code decides, so the push fails with transport, retryable.',
  in: getEvent('page view', {
    id: 'd1e2f3a4b5c60010',
    timestamp: 1700000910000,
  }),
  respond: {
    status: 401,
    body: { code: 40100, message: 'Too many requests' },
  },
  outcome: { status: 'failed', code: 'transport', retryable: true },
};

/** TikTok throttles the advertiser: a QPS code in the HTTP 200 body. */
export const qpsLimited: Flow.StepExample = {
  public: false,
  description:
    'TikTok answers HTTP 200 with a code for too many calls per second: the push fails with transport, retryable.',
  in: getEvent('page view', {
    id: 'd1e2f3a4b5c60011',
    timestamp: 1700000911000,
  }),
  respond: { status: 200, body: { code: 40133, message: 'Throttled' } },
  outcome: { status: 'failed', code: 'transport', retryable: true },
};

/** TikTok's answer while test_event_code is set: shown under Test Events. */
export const testModeAnswer: Flow.StepExample<Partial<Settings>> = {
  public: false,
  title: 'Test mode',
  description:
    "With test_event_code set, the request carries it at the top level; TikTok answers code 0 as for any event and shows it under the pixel's Test Events. The push counts as done.",
  settings: { test_event_code: 'TEST123' },
  in: pageView.in,
  mapping: pageView.mapping,
  respond: {
    status: 200,
    body: {
      message: 'OK',
      code: 0,
      request_id: '2023112309182401C0A8E0F1A2B3C4D5E6',
      data: {},
    },
  },
  out: [
    [
      'sendServer',
      ENDPOINT,
      JSON.stringify({
        event_source: 'web',
        event_source_id: 'PIXEL_CODE',
        partner_name: 'walkerOS',
        data: [
          {
            event: 'page_view',
            event_time: 1700000902,
            event_id: 'd1e2f3a4b5c60003',
            page: { url: 'https://example.com/docs/' },
            properties: {},
          },
        ],
        test_event_code: 'TEST123',
      }),
      HEADERS,
    ],
  ],
};
