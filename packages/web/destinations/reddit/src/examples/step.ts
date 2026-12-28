import type { Flow } from '@walkeros/core';
import { createEvent, getEvent } from '@walkeros/core';

const PIXEL = 'a2_abcdef123456';

export const init: Flow.StepExample = {
  title: 'Start',
  description:
    "The destination loads Reddit's script and starts the pixel. That sends no event yet.",
  settings: { pixelId: PIXEL },
  config: { loadScript: true },
  out: [['window.rdt', 'init', PIXEL]],
};

export const pageView: Flow.StepExample = {
  title: 'Page visit',
  description: "A page view is Reddit's PageVisit, also without a rule.",
  in: getEvent('page view', { id: 'f0cc5f6fec3d8eeb' }),
  out: [
    ['window.rdt', 'track', 'PageVisit', { conversionId: 'f0cc5f6fec3d8eeb' }],
  ],
};

export const lead: Flow.StepExample = {
  title: 'Lead with email and phone',
  description:
    "A form submit is sent as a Lead with the visitor's email and phone in the form Reddit's script hashes before it sends them.",
  in: getEvent('form submit', {
    id: '3c3138ff86cf4f05',
    data: { email: ' John@Shop.example ', phone: '+1 (555) 444-1234' },
  }),
  mapping: {
    name: 'Lead',
    data: {
      map: {
        user: { map: { email: 'data.email', phone_number: 'data.phone' } },
      },
    },
  },
  out: [
    [
      'window.rdt',
      'track',
      'Lead',
      {
        conversionId: '3c3138ff86cf4f05',
        email: 'John@Shop.example',
        phoneNumber: '+15554441234',
      },
    ],
  ],
};

export const purchase: Flow.StepExample = {
  title: 'Purchase',
  description:
    'A completed order is sent as a Purchase with amount, currency and the order id by which Reddit counts it once.',
  in: getEvent('order complete'),
  mapping: {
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
  out: [
    [
      'window.rdt',
      'track',
      'Purchase',
      { conversionId: '0rd3r1d', value: 462, currency: 'EUR' },
    ],
  ],
};

export const purchaseFromDataLayer: Flow.StepExample = {
  title: 'Purchase from the dataLayer',
  description:
    'A purchase the shop pushes to the dataLayer is sent with its items under the names Reddit uses, and with their number.',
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
    name: 'Purchase',
    data: {
      map: {
        event_metadata: {
          map: {
            conversion_id: 'data.ecommerce.transaction_id',
            value_decimal: 'data.ecommerce.value',
            currency: 'data.ecommerce.currency',
            item_count: {
              fn: (event: unknown) => {
                let items = event;
                for (const key of ['data', 'ecommerce', 'items'])
                  items =
                    typeof items === 'object' && items
                      ? Reflect.get(items, key)
                      : undefined;
                if (!Array.isArray(items)) return;
                // An item without a quantity is one
                return items.reduce(
                  (sum, item) => sum + Number(item?.quantity ?? 1),
                  0,
                );
              },
            },
            products: {
              loop: [
                'data.ecommerce.items',
                {
                  map: {
                    id: 'item_id',
                    name: 'item_name',
                    category: 'item_category',
                    quantity: 'quantity',
                    item_price: 'price',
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
      'window.rdt',
      'track',
      'Purchase',
      {
        conversionId: 'T-12345',
        value: 45.42,
        currency: 'EUR',
        itemCount: 3,
        products: [
          { id: 'SKU-1', name: 'Cap', quantity: 2, itemPrice: 12.71 },
          { id: 'SKU-2', name: 'Bag', quantity: 1, itemPrice: 20 },
        ],
      },
    ],
  ],
};

export const signUp: Flow.StepExample = {
  title: 'Sign up',
  description:
    "A user signup is sent as a SignUp with the walkerOS user id, which Reddit's script hashes.",
  in: getEvent('user signup', {
    id: '0ffa5f136beed176',
    user: { id: 'us3r' },
  }),
  mapping: {
    name: 'SignUp',
    data: { map: { user: { map: { external_id: 'user.id' } } } },
  },
  out: [
    [
      'window.rdt',
      'track',
      'SignUp',
      { conversionId: '0ffa5f136beed176', externalId: 'us3r' },
    ],
  ],
};

export const customEvent: Flow.StepExample = {
  title: 'Custom event',
  description:
    'Every event that is none of the eight names Reddit knows is a custom event under its own name.',
  in: getEvent('product view'),
  out: [
    [
      'window.rdt',
      'track',
      'Custom',
      {
        conversionId: getEvent('product view').id,
        customEventName: 'product view',
      },
    ],
  ],
};

/** A silent rule sends nothing. */
export const silentRule: Flow.StepExample = {
  public: false,
  description: 'A rule with silent: true makes no call.',
  in: getEvent('page view'),
  mapping: { silent: true },
  out: [],
};

/** Reddit has no consent command: its cookies are what it can let go of. */
export const consentRevoke: Flow.StepExample = {
  public: false,
  description:
    "For a destination with config.consent { marketing: true }, revoking marketing deletes the pixel's cookies, the hashed email and phone among them.",
  command: 'consent',
  in: { marketing: false },
  config: { consent: { marketing: true } },
  out: [['window.rdt', 'disableFirstPartyCookies']],
};

/** A guest without an email: no identity key leaves. */
export const guest: Flow.StepExample = {
  public: false,
  description:
    'A lead without a value for email or phone goes without the keys.',
  in: getEvent('form submit', { id: '3c3138ff86cf4f05', data: { email: '' } }),
  mapping: lead.mapping,
  out: [['window.rdt', 'track', 'Lead', { conversionId: '3c3138ff86cf4f05' }]],
};

/** GA4's name: Reddit takes it, and no campaign can use it. */
export const misspelled: Flow.StepExample = {
  public: false,
  description:
    "A rule named like one of Reddit's events, but spelled another way, is sent as a custom event, and one ERROR line gives the right name.",
  in: getEvent('order complete', { id: '235d0d7bd7a213f2' }),
  mapping: { name: 'purchase' },
  out: [
    [
      'window.rdt',
      'track',
      'Custom',
      { conversionId: '235d0d7bd7a213f2', customEventName: 'purchase' },
    ],
  ],
};

/** An amount or an email beside event_metadata and user. */
export const wrongPlace: Flow.StepExample = {
  public: false,
  description:
    'Fields that are not under event_metadata or user are left out, and one ERROR line names them.',
  in: getEvent('order complete', { id: '235d0d7bd7a213f2' }),
  mapping: { name: 'Purchase', data: { map: { value: 'data.value' } } },
  out: [
    ['window.rdt', 'track', 'Purchase', { conversionId: '235d0d7bd7a213f2' }],
  ],
};

/** The pixel takes an opt-out for the whole page only. */
export const optOut: Flow.StepExample = {
  public: false,
  description:
    'An event whose rule maps user.opt_out to true is not sent, because the pixel cannot mark one event.',
  in: getEvent('order complete'),
  mapping: {
    name: 'Purchase',
    data: { map: { user: { map: { opt_out: { value: true } } } } },
  },
  out: [],
  outcome: { status: 'failed', code: 'mapping', retryable: false },
};
