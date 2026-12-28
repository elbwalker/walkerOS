import type { Flow } from '@walkeros/core';
import type { Rule } from '../types';
import { createEvent, getEvent } from '@walkeros/core';

const orderRule = {
  settings: {
    eventId: { value: 'tw-o8z6j-o8z21' },
    value: 'data.value',
    currency: 'data.currency',
  },
  data: { map: { conversion_id: 'data.id' } },
};

export const init: Flow.StepExample = {
  title: 'Start and page view',
  description:
    "The destination loads X's script, turns off what it sends by itself and starts the pixel, which counts the page view of this page.",
  settings: { pixelId: 'o8z6j' },
  config: { loadScript: true },
  out: [
    ['window.twq', 'set', 'autoConfig', 'false', 'o8z6j'],
    ['window.twq', 'set', 'autoAdvancedMatching', 'false', 'o8z6j'],
    ['window.twq', 'set', 'dataLayerTracking', 'false', 'o8z6j'],
    ['window.twq', 'set', 'autoDwellTracking', 'false', 'o8z6j'],
    ['window.twq', 'config', 'o8z6j'],
  ],
};

export const pageView: Flow.StepExample = {
  title: 'Page view of a route',
  description:
    'A page view of another address than the last one, such as a route in a single-page app, is counted without a mapping rule.',
  in: getEvent('page view', {
    source: {
      type: 'browser',
      platform: 'web',
      url: 'https://www.example.com/docs/',
    },
  }),
  out: [['window.twq', 'config', 'o8z6j']],
};

export const purchase: Flow.StepExample = {
  title: 'Purchase',
  description:
    'A completed order is sent as the conversion of its Event ID, with value, currency and the order id by which X counts it once.',
  in: getEvent('order complete'),
  mapping: orderRule,
  out: [
    [
      'window.twq',
      'event',
      'tw-o8z6j-o8z21',
      { conversion_id: '0rd3r1d', value: 462, currency: 'EUR' },
    ],
  ],
};

export const purchaseFromDataLayer: Flow.StepExample = {
  title: 'Purchase from the dataLayer',
  description:
    'A purchase the shop pushes to the dataLayer is sent with its items under the names X uses.',
  in: createEvent({
    name: 'dataLayer purchase',
    id: '44444444dddddddd',
    data: {
      ecommerce: {
        transaction_id: 'T-12345',
        value: 45.42,
        currency: 'EUR',
        items: [
          { item_id: 'SKU-1', item_name: 'Cap', quantity: 2, price: 12.71 },
          { item_id: 'SKU-2', item_name: 'Bag', quantity: 1, price: 20 },
        ],
      },
    },
  }),
  mapping: {
    settings: {
      eventId: { value: 'tw-o8z6j-o8z21' },
      value: 'data.ecommerce.value',
      currency: 'data.ecommerce.currency',
    },
    data: {
      map: {
        conversion_id: 'data.ecommerce.transaction_id',
        contents: {
          loop: [
            'data.ecommerce.items',
            {
              map: {
                content_id: 'item_id',
                content_name: 'item_name',
                content_price: 'price',
                num_items: 'quantity',
              },
            },
          ],
        },
      },
    },
  },
  out: [
    [
      'window.twq',
      'event',
      'tw-o8z6j-o8z21',
      {
        conversion_id: 'T-12345',
        value: 45.42,
        currency: 'EUR',
        contents: [
          {
            content_id: 'SKU-1',
            content_name: 'Cap',
            content_price: 12.71,
            num_items: 2,
          },
          {
            content_id: 'SKU-2',
            content_name: 'Bag',
            content_price: 20,
            num_items: 1,
          },
        ],
      },
    ],
  ],
};

export const lead: Flow.StepExample = {
  title: 'Lead with email and phone',
  description:
    "A form submit is sent with the visitor's email and phone in the form X's script hashes before it sends them.",
  in: getEvent('form submit', {
    id: '3c3138ff86cf4f05',
    data: { email: ' John@Shop.example ', phone: '+1 (123) 456-7890' },
  }),
  mapping: {
    settings: { eventId: { value: 'tw-o8z6j-o8z22' } },
    data: {
      map: {
        user_data: { map: { email: 'data.email', phone: 'data.phone' } },
      },
    },
  },
  out: [
    [
      'window.twq',
      'event',
      'tw-o8z6j-o8z22',
      {
        conversion_id: '3c3138ff86cf4f05',
        email_address: 'john@shop.example',
        phone_number: '+11234567890',
      },
    ],
  ],
};

export const keyPage: Flow.StepExample = {
  title: 'View of a key page',
  description:
    'A page that stands for a conversion: the rule names an Event ID, and its condition the page. Without the condition every page view would count.',
  in: getEvent('page view', {
    id: 'f0cc5f6fec3d8eeb',
    source: {
      type: 'browser',
      platform: 'web',
      url: 'https://www.example.com/pricing/',
    },
  }),
  mapping: {
    condition: (_, { event }) => !!event.source?.url?.includes('/pricing/'),
    settings: { eventId: { value: 'tw-o8z6j-o8z23' } },
  } satisfies Rule,
  out: [
    ['window.twq', 'config', 'o8z6j'],
    [
      'window.twq',
      'event',
      'tw-o8z6j-o8z23',
      { conversion_id: 'f0cc5f6fec3d8eeb' },
    ],
  ],
};

/** X takes no event name, so an event no rule maps is not sent. */
export const unmappedEvent: Flow.StepExample = {
  public: false,
  description: 'An event no rule gives an Event ID is not sent.',
  in: getEvent('product view'),
  out: [],
};

/** A silent rule sends nothing, not even the page view. */
export const silentRule: Flow.StepExample = {
  public: false,
  description: 'A rule with silent: true makes no call.',
  in: getEvent('page view', {
    source: {
      type: 'browser',
      platform: 'web',
      url: 'https://www.example.com/docs/',
    },
  }),
  mapping: { silent: true },
  out: [],
};

/** The pixel has no consent call, so there is nothing to tell X's script. */
export const consentRevoke: Flow.StepExample = {
  public: false,
  description:
    "For a destination with config.consent { marketing: true }, revoking marketing makes no vendor call: X's script has none, and with its automatic features off nothing leaves without walkerOS.",
  command: 'consent',
  in: { marketing: false },
  config: { consent: { marketing: true } },
  out: [],
};

/** A guest without email or phone: no identity key leaves. */
export const guest: Flow.StepExample = {
  public: false,
  description:
    "A lead without a value for email or phone is sent without the keys, because X's script hashes an empty text too.",
  in: getEvent('form submit', {
    id: '3c3138ff86cf4f05',
    data: { email: '' },
  }),
  mapping: lead.mapping,
  out: [
    [
      'window.twq',
      'event',
      'tw-o8z6j-o8z22',
      { conversion_id: '3c3138ff86cf4f05' },
    ],
  ],
};

/** A plain text is a path into the event: no Event ID, no conversion. */
export const eventIdAsPath: Flow.StepExample = {
  public: false,
  description:
    'An Event ID written as a plain text resolves to nothing, and the push fails with missing-input.',
  in: getEvent('form submit'),
  mapping: { settings: { eventId: 'tw-o8z6j-o8z22' } },
  out: [],
  outcome: { status: 'failed', code: 'missing-input', retryable: false },
};

/** Sent as mapped: X tells nobody that it does not know the id. */
export const eventName: Flow.StepExample = {
  public: false,
  description:
    'A name in place of the Event ID is sent as mapped, and one ERROR line says that X may not count it.',
  in: getEvent('order complete'),
  mapping: { settings: { eventId: { value: 'Purchase' } } },
  out: [
    [
      'window.twq',
      'event',
      'Purchase',
      { conversion_id: getEvent('order complete').id },
    ],
  ],
};
