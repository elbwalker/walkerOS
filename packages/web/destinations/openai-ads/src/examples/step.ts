import type { Flow } from '@walkeros/core';
import type { Settings } from '../types';
import { createEvent, getEvent } from '@walkeros/core';
import {
  orderComplete,
  pageView as pageViewRule,
  productAdd,
  productView,
} from '../rules';

/**
 * The four standard events run on the destination's own rules. The hashes of
 * user@example.com, +1 (415) 555-2671, customer_12345, Ada and Lovelace are the
 * ones OpenAI publishes (https://developers.openai.com/ads/measurement-pixel).
 * Functions in mappings are published as source code, so they must not use
 * imported helpers.
 */
const PIXEL = 'px_abc123';

// sha256('us3r'), the user id of the generated events
const USER = {
  external_id_sha256:
    '273f9a3cb7d30a28b5e1a1040f4f0becae0bb574fab1f05e5653e78e93d2eb69',
};

const visitor = (user: Record<string, string>): Flow.StepEffect => [
  'window.oaiq',
  'init',
  { pixelId: PIXEL, user },
];

const measure = (...call: unknown[]): Flow.StepEffect => [
  'window.oaiq',
  'measureSingle',
  PIXEL,
  ...call,
];

export const init: Flow.StepExample<Partial<Settings>> = {
  title: 'Initialization',
  description:
    "The destination loads OpenAI's script and starts the pixel. OpenAI sends no page view by itself.",
  settings: { pixelId: PIXEL },
  config: { loadScript: true },
  out: [['window.oaiq', 'init', { pixelId: PIXEL }]],
};

export const purchaseFromDataLayer: Flow.StepExample = {
  title: 'Purchase from the dataLayer',
  description:
    'A purchase the shop pushes as dataLayer.push({ event: "purchase", ecommerce }) is sent as order_created with the order id, the amount in minor units and one content per item.',
  in: createEvent({
    name: 'dataLayer purchase',
    id: '44444444dddddddd',
    data: {
      ecommerce: {
        transaction_id: 'T-12345',
        value: 25.99,
        currency: 'EUR',
        items: [
          { item_id: 'SKU-1', item_name: 'Cap', quantity: 1, price: 25.99 },
        ],
      },
    },
    source: { type: 'dataLayer', platform: 'web', url: 'https://example.com/' },
  }),
  mapping: {
    name: 'order_created',
    data: {
      map: {
        id: 'data.ecommerce.transaction_id',
        external_id: 'user.id',
        amount: 'data.ecommerce.value',
        currency: 'data.ecommerce.currency',
        contents: {
          loop: [
            'data.ecommerce.items',
            {
              map: {
                id: 'item_id',
                name: 'item_name',
                quantity: 'quantity',
                amount: 'price',
              },
            },
          ],
        },
      },
    },
  },
  out: [
    visitor(USER),
    measure(
      'order_created',
      {
        type: 'contents',
        amount: 2599,
        currency: 'EUR',
        contents: [{ id: 'SKU-1', name: 'Cap', quantity: 1, amount: 2599 }],
      },
      { event_id: 'T-12345' },
    ),
  ],
};

export const purchase: Flow.StepExample = {
  title: 'Purchase',
  description:
    'An order complete is sent as order_created with the order id, the total in minor units and one content per product.',
  in: getEvent('order complete'),
  mapping: orderComplete,
  out: [
    visitor(USER),
    measure(
      'order_created',
      {
        type: 'contents',
        amount: 46722,
        currency: 'EUR',
        contents: [
          { id: 'ers', name: 'Everyday Ruck Snack', amount: 42000 },
          { id: 'cc', name: 'Cool Cap', amount: 4200 },
        ],
      },
      { event_id: '0rd3r1d' },
    ),
  ],
};

export const pageView: Flow.StepExample = {
  title: 'Page view',
  description:
    'A page view is sent as page_viewed. OpenAI reads the address of the page itself.',
  in: getEvent('page view'),
  mapping: pageViewRule,
  out: [
    visitor(USER),
    measure(
      'page_viewed',
      { type: 'contents' },
      { event_id: 'f0cc5f6fec3d8eeb' },
    ),
  ],
};

export const productViewed: Flow.StepExample = {
  title: 'Product view',
  description:
    'A product view is sent as contents_viewed with the product and its price in minor units.',
  in: getEvent('product view'),
  mapping: productView,
  out: [
    visitor(USER),
    measure(
      'contents_viewed',
      {
        type: 'contents',
        contents: [
          {
            id: 'ers',
            name: 'Everyday Ruck Snack',
            amount: 42000,
            currency: 'EUR',
          },
        ],
      },
      { event_id: 'db22fb16c70f663d' },
    ),
  ],
};

export const productAdded: Flow.StepExample = {
  title: 'Add to cart',
  description:
    'A product add is sent as items_added with the product, its quantity and its price in minor units.',
  in: getEvent('product add'),
  mapping: productAdd,
  out: [
    visitor(USER),
    measure(
      'items_added',
      {
        type: 'contents',
        contents: [
          {
            id: 'ers',
            name: 'Everyday Ruck Snack',
            quantity: 1,
            amount: 42000,
            currency: 'EUR',
          },
        ],
      },
      { event_id: '83e860384d50953f' },
    ),
  ],
};

export const lead: Flow.StepExample = {
  title: 'Lead with match keys',
  description:
    "A submitted form is sent as lead_created. The visitor's email, phone, id and name are hashed in the browser before OpenAI's script gets them; country, city, region and postal code go in clear.",
  in: getEvent('form submit', {
    user: {
      id: 'customer_12345',
      email: 'User@example.com ',
      phone: '+1 (415) 555-2671',
      firstName: 'Ada',
      lastName: 'Lovelace',
      country: 'us',
      region: 'California',
      city: 'San Francisco',
      zip: '94107',
    },
  }),
  mapping: {
    name: 'lead_created',
    data: {
      map: {
        external_id: 'user.id',
        email: 'user.email',
        phone: 'user.phone',
        first_name: 'user.firstName',
        last_name: 'user.lastName',
        country: 'user.country',
        region: 'user.region',
        city: 'user.city',
        postal_code: 'user.zip',
      },
    },
  },
  out: [
    visitor({
      email_sha256:
        'b4c9a289323b21a01c3e940f150eb9b8c542587f1abfd8f0e1cc1ffc5e475514',
      phone_number_sha256:
        '758fbf68945f21c416814c539ab578876c8d98fb69e6da692def92cd52417fe0',
      external_id_sha256:
        '73d83a078369bb4f0971b317aa7797a91cf5c0df1b62161c2e47d75c33ab5b6e',
      first_name_sha256:
        'fdee430d40bd57deeac186cd9790033d0f06f909a8806e7ce6e717ab7c7d5029',
      last_name_sha256:
        'fb1e7ec987523d2cb9e022cec1d6ae7c99dc46edfae4fe51254025fe4bea571f',
      country: 'US',
      region: 'California',
      city: 'San Francisco',
      postal_code: '94107',
    }),
    measure(
      'lead_created',
      { type: 'customer_action' },
      { event_id: '3c3138ff86cf4f05' },
    ),
  ],
};

export const subscription: Flow.StepExample = {
  title: 'Subscription',
  description:
    'A paid subscription is sent as subscription_created with its plan and amount.',
  in: createEvent({
    name: 'subscription start',
    id: '55555555eeeeeeee',
    data: { plan: 'pro_monthly', value: 20, currency: 'USD' },
  }),
  mapping: {
    name: 'subscription_created',
    data: {
      map: {
        plan_id: 'data.plan',
        amount: 'data.value',
        currency: 'data.currency',
      },
    },
  },
  out: [
    measure(
      'subscription_created',
      {
        type: 'plan_enrollment',
        amount: 2000,
        currency: 'USD',
        plan_id: 'pro_monthly',
      },
      { event_id: '55555555eeeeeeee' },
    ),
  ],
};

export const customEvent: Flow.StepExample = {
  title: 'Custom event',
  description:
    'A rule name that is no standard event is sent as a custom event, in lower case and with _ for a space.',
  in: createEvent({ name: 'quote request', id: '66666666ffffffff', data: {} }),
  mapping: { name: 'Quote requested' },
  out: [
    measure(
      'custom',
      { type: 'custom' },
      {
        event_id: '66666666ffffffff',
        custom_event_name: 'quote_requested',
      },
    ),
  ],
};

export const otherEvent: Flow.StepExample = {
  public: false,
  description:
    'Without a mapping in the config, an event other than page view, product view, product add and order complete is ignored: nothing is sent.',
  in: getEvent('form submit'),
  out: [],
};

export const silentRule: Flow.StepExample = {
  public: false,
  description: 'A rule with silent: true sends no event.',
  in: getEvent('form submit'),
  mapping: { silent: true },
  out: [],
};

export const consentRevoke: Flow.StepExample = {
  public: false,
  description:
    "For a destination with config.consent { marketing: true }, revoking marketing tells OpenAI's pixel, which then sends no event and deletes its two reference cookies.",
  command: 'consent',
  in: { marketing: false },
  config: { consent: { marketing: true } },
  out: [['window.oaiq', 'consent', false]],
};

export const unnamedEvent: Flow.StepExample = {
  public: false,
  description:
    'A rule without a name gives the event no OpenAI name: the push fails with missing-input and nothing is sent.',
  in: getEvent('form submit'),
  mapping: { data: { map: { email: 'user.email' } } },
  out: [],
  outcome: { status: 'failed', code: 'missing-input', retryable: false },
};

export const appEvent: Flow.StepExample = {
  public: false,
  description:
    'app_installed and app_opened do not exist in the browser: the push fails with missing-input and nothing is sent.',
  in: getEvent('form submit'),
  mapping: { name: 'app_opened' },
  out: [],
  outcome: { status: 'failed', code: 'missing-input', retryable: false },
};

export const invalidCustomName: Flow.StepExample = {
  public: false,
  description:
    'A custom event name with other characters than letters, digits, _ and - fails with missing-input and nothing is sent.',
  in: getEvent('form submit'),
  mapping: { name: 'Angebot für Sie' },
  out: [],
  outcome: { status: 'failed', code: 'missing-input', retryable: false },
};

export const amountWithoutCurrency: Flow.StepExample = {
  public: false,
  description:
    "An amount without a currency has no minor unit: it is sent as mapped, OpenAI's script drops the whole order for it, and one ERROR line (not-sent) names it.",
  in: {
    ...getEvent('order complete'),
    data: { id: '0rd3r1d', total: 467.22 },
    user: {},
  },
  mapping: orderComplete,
  out: [
    measure(
      'order_created',
      {
        type: 'contents',
        amount: 467.22,
        contents: [
          { id: 'ers', name: 'Everyday Ruck Snack', amount: 420 },
          { id: 'cc', name: 'Cool Cap', amount: 42 },
        ],
      },
      { event_id: '0rd3r1d' },
    ),
  ],
};
