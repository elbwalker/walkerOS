import type { Flow } from '@walkeros/core';
import { createEvent, getEvent } from '@walkeros/core';

/**
 * Bing UET CAPI step examples.
 *
 * At push time, the destination calls
 * `env.sendServer(endpoint, JSON.stringify(body), options)` where
 * `endpoint = ${settings.url}${settings.tagId}/events`
 * and `body = { data: [capiEvent], dataProvider }`.
 *
 * Test fixture pins `tagId = 'UET-12345'` and the default url, so every
 * endpoint resolves to:
 *   https://capi.uet.microsoft.com/v1/UET-12345/events
 *
 * Body is emitted with keys in the order the destination assembles them:
 *   1. eventType
 *   2. eventId
 *   3. eventTime (unix seconds; `Math.round(event.timestamp / 1000)`)
 *   4. adStorageConsent
 *   5. userData (hashed - only `em`, `ph` via SHA-256)
 *   6. eventName (only when eventType === 'custom')
 *   7. eventSourceUrl (only when event.source.url is set)
 *   8. customData (only when it has keys)
 *
 * The `options` argument carries the Authorization + Content-Type headers.
 */
const ENDPOINT = 'https://capi.uet.microsoft.com/v1/UET-12345/events';
const OPTIONS = {
  headers: {
    Authorization: 'Bearer s3cr3t',
    'Content-Type': 'application/json',
  },
};

export const purchase: Flow.StepExample = {
  title: 'Purchase',
  description:
    "A completed order is sent to the Bing UET CAPI with transaction id, value, items and the visitor's anonymous ID.",
  in: getEvent('order complete', {
    id: 'b1c2d3e4f5a60001',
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
    name: 'purchase',
    data: {
      map: {
        customData: {
          map: {
            value: 'data.value',
            currency: { key: 'data.currency', value: 'EUR' },
            transactionId: 'data.id',
            pageType: { value: 'purchase' },
            items: {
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
                    price: 'data.price',
                    quantity: { key: 'data.quantity', value: 1 },
                  },
                },
              ],
            },
          },
        },
        userData: {
          map: {
            anonymousId: 'user.device',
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
            eventType: 'custom',
            eventId: 'b1c2d3e4f5a60001',
            eventTime: 1700000900,
            adStorageConsent: 'G',
            userData: {
              anonymousId: 'device-456',
            },
            eventName: 'purchase',
            eventSourceUrl: 'https://shop.example.com/checkout/complete',
            customData: {
              value: 249.99,
              currency: 'EUR',
              transactionId: 'ORD-300',
              pageType: 'purchase',
              items: [
                {
                  id: 'SKU-A1',
                  name: 'Widget Pro',
                  price: 124.99,
                  quantity: 2,
                },
              ],
            },
          },
        ],
        dataProvider: 'walkerOS',
      }),
      OPTIONS,
    ],
  ],
};

export const pageView: Flow.StepExample = {
  title: 'Page view',
  description:
    "A page view is sent to the Bing UET CAPI with eventType pageLoad, the visitor's anonymous ID and the source URL.",
  in: getEvent('page view', {
    id: 'b1c2d3e4f5a60002',
    timestamp: 1700000901000,
    user: { device: 'device-456' },
    source: {
      type: 'browser',
      platform: 'web',
      url: 'https://example.com/docs/',
    },
  }),
  mapping: {
    data: {
      map: {
        userData: {
          map: {
            anonymousId: 'user.device',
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
            eventType: 'pageLoad',
            eventId: 'b1c2d3e4f5a60002',
            eventTime: 1700000901,
            adStorageConsent: 'G',
            userData: {
              anonymousId: 'device-456',
            },
            eventSourceUrl: 'https://example.com/docs/',
          },
        ],
        dataProvider: 'walkerOS',
      }),
      OPTIONS,
    ],
  ],
};

export const lead: Flow.StepExample = {
  title: 'Lead',
  description:
    'A newsletter form submission is sent to Bing UET as a lead event with the SHA-256 hashed email.',
  in: createEvent({
    name: 'form submit',
    id: 'b1c2d3e4f5a60003',
    timestamp: 1700000902000,
    data: { id: 'newsletter-form', name: 'newsletter' },
    user: { email: 'user@example.com' },
    source: {
      type: 'browser',
      platform: 'web',
      url: 'https://example.com/contact',
    },
  }),
  mapping: {
    name: 'lead',
    data: {
      map: {
        userData: {
          map: {
            em: 'user.email',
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
            eventType: 'custom',
            eventId: 'b1c2d3e4f5a60003',
            eventTime: 1700000902,
            adStorageConsent: 'G',
            userData: {
              // sha256(normalizeEmail('user@example.com'))
              em: 'b4c9a289323b21a01c3e940f150eb9b8c542587f1abfd8f0e1cc1ffc5e475514',
            },
            eventName: 'lead',
            eventSourceUrl: 'https://example.com/contact',
          },
        ],
        dataProvider: 'walkerOS',
      }),
      OPTIONS,
    ],
  ],
};

export const addToCart: Flow.StepExample = {
  title: 'Add to cart',
  description:
    "A product add is sent to Bing UET as an add_to_cart event with value, currency, item details and the visitor's anonymous ID.",
  in: getEvent('product add', {
    id: 'b1c2d3e4f5a60004',
    timestamp: 1700000903000,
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
    user: { device: 'device-456' },
    source: {
      type: 'browser',
      platform: 'web',
      url: 'https://shop.example.com/products/running-shoes',
    },
  }),
  mapping: {
    name: 'add_to_cart',
    data: {
      map: {
        customData: {
          map: {
            // price times quantity, 1 when the event has none
            value: {
              fn: (event: unknown) => {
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
            items: {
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
                    price: 'data.price',
                    quantity: { key: 'data.quantity', value: 1 },
                  },
                },
              ],
            },
          },
        },
        userData: {
          map: {
            anonymousId: 'user.device',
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
            eventType: 'custom',
            eventId: 'b1c2d3e4f5a60004',
            eventTime: 1700000903,
            adStorageConsent: 'G',
            userData: {
              anonymousId: 'device-456',
            },
            eventName: 'add_to_cart',
            eventSourceUrl: 'https://shop.example.com/products/running-shoes',
            customData: {
              value: 89.99,
              currency: 'EUR',
              items: [
                {
                  id: 'SKU-B2',
                  name: 'Running Shoes',
                  price: 89.99,
                  quantity: 1,
                },
              ],
            },
          },
        ],
        dataProvider: 'walkerOS',
      }),
      OPTIONS,
    ],
  ],
};

export const addToCartQuantity: Flow.StepExample = {
  public: false,
  title: 'Add to cart, two units',
  description:
    'Two units of a product are added: add_to_cart carries the price times the quantity as its value.',
  in: getEvent('product add', {
    id: 'b1c2d3e4f5a60005',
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
    user: { device: 'device-456' },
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
            eventType: 'custom',
            eventId: 'b1c2d3e4f5a60005',
            eventTime: 1700000904,
            adStorageConsent: 'G',
            userData: {
              anonymousId: 'device-456',
            },
            eventName: 'add_to_cart',
            eventSourceUrl: 'https://shop.example.com/products/running-shoes',
            customData: {
              value: 179.98,
              currency: 'EUR',
              items: [
                {
                  id: 'SKU-B2',
                  name: 'Running Shoes',
                  price: 89.99,
                  quantity: 2,
                },
              ],
            },
          },
        ],
        dataProvider: 'walkerOS',
      }),
      OPTIONS,
    ],
  ],
};

/**
 * Microsoft accepts the event under a 200 and names the optional fields it
 * removed from it, as its documented error answer lists them.
 */
export const fieldsRemoved: Flow.StepExample = {
  public: false,
  title: 'Fields removed under a 200',
  description:
    'Microsoft accepts the event and removes an optional field it cannot accept: the push is done, and one WARN line names each removed field with its error code.',
  in: purchase.in,
  mapping: purchase.mapping,
  respond: {
    status: 200,
    body: {
      error: {
        code: 'ValidationError',
        message:
          'One or multiple parameters did not pass validation checks, see details. Note that only the first 10 errors and warnings are shown.',
        details: [
          {
            index: 0,
            propertyName: 'data[0].referrerUrl',
            errorMessage: "'referrerUrl' must be a valid URL.",
            errorCode: 'InvalidUrl',
            isWarning: true,
          },
          {
            index: 0,
            propertyName: 'data[0].userData.em',
            errorMessage: "'em' must be a valid SHA256 string.",
            errorCode: 'InvalidSha256',
            isWarning: true,
          },
        ],
      },
    },
  },
  out: purchase.out,
};

/** A silent rule sends nothing to Bing UET CAPI. */
export const silentRule: Flow.StepExample = {
  public: false,
  description: 'A rule with silent: true sends no request to Bing UET CAPI.',
  in: getEvent('page view', { timestamp: 1700000990000 }),
  mapping: { silent: true },
  out: [],
};
