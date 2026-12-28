import type { Flow } from '@walkeros/core';
import { createEvent, getEvent } from '@walkeros/core';

const revenue = {
  revenue_value: 'data.value',
  currency: 'data.currency',
};

export const purchaseFromDataLayer: Flow.StepExample = {
  title: 'Purchase from the dataLayer',
  description:
    'A purchase the shop pushes as dataLayer.push({ event: "purchase", ecommerce }) is sent with its revenue, currency and order id.',
  in: createEvent({
    name: 'dataLayer purchase',
    id: '44444444dddddddd',
    data: {
      ecommerce: {
        transaction_id: 'T-12345',
        value: 25.42,
        currency: 'EUR',
        items: [{ item_id: 'SKU-1', quantity: 1 }],
      },
    },
    source: {
      type: 'dataLayer',
      platform: 'web',
      url: 'https://example.com/',
    },
  }),
  mapping: {
    name: 'purchase',
    data: {
      map: {
        revenue_value: 'data.ecommerce.value',
        currency: 'data.ecommerce.currency',
        transaction_id: 'data.ecommerce.transaction_id',
      },
    },
  },
  out: [
    [
      'window.UET.push',
      'event',
      'purchase',
      {
        event_id: '44444444dddddddd',
        revenue_value: 25.42,
        currency: 'EUR',
        transaction_id: 'T-12345',
      },
    ],
  ],
};

export const purchase: Flow.StepExample = {
  title: 'Purchase',
  description:
    'A completed order is sent as a purchase with its revenue, currency and order id.',
  in: getEvent('order complete'),
  mapping: {
    name: 'purchase',
    data: { map: { ...revenue, transaction_id: 'data.id' } },
  },
  out: [
    [
      'window.UET.push',
      'event',
      'purchase',
      {
        event_id: '235d0d7bd7a213f2',
        revenue_value: 462,
        currency: 'EUR',
        transaction_id: '0rd3r1d',
      },
    ],
  ],
};

export const pageView: Flow.StepExample = {
  title: 'Page view',
  description:
    'A page view needs no mapping: it is sent with the path, query and hash of the page.',
  in: getEvent('page view', {
    source: {
      type: 'browser',
      platform: 'web',
      url: 'https://www.example.com/docs/?foo=bar#hash',
    },
  }),
  out: [
    [
      'window.UET.push',
      'event',
      'page_view',
      { page_path: '/docs/?foo=bar#hash' },
    ],
  ],
};

export const lead: Flow.StepExample = {
  title: 'Lead',
  description:
    'A submitted form is sent as generate_lead with its category and label.',
  in: getEvent('form submit'),
  mapping: {
    name: 'generate_lead',
    data: {
      map: {
        event_category: { value: 'form' },
        event_label: 'data.name',
      },
    },
  },
  out: [
    [
      'window.UET.push',
      'event',
      'generate_lead',
      {
        event_id: '3c3138ff86cf4f05',
        event_category: 'form',
        event_label: 'contact',
      },
    ],
  ],
};

export const addToCart: Flow.StepExample = {
  title: 'Add to cart',
  description:
    'A product added to the cart is sent with the product id and page type Microsoft uses for remarketing.',
  in: getEvent('product add'),
  mapping: {
    name: 'add_to_cart',
    data: {
      map: {
        ecomm_prodid: 'data.id',
        ecomm_pagetype: { value: 'cart' },
        revenue_value: 'data.price',
        currency: 'data.currency',
      },
    },
  },
  out: [
    [
      'window.UET.push',
      'event',
      'add_to_cart',
      {
        event_id: '83e860384d50953f',
        ecomm_prodid: 'ers',
        ecomm_pagetype: 'cart',
        revenue_value: 420,
        currency: 'EUR',
      },
    ],
  ],
};

export const enhancedConversion: Flow.StepExample = {
  title: 'Enhanced conversion',
  description:
    "A sign-up carries the visitor's email and phone as pid; Microsoft's script hashes both in the browser.",
  in: getEvent('user signup', {
    user: { email: 'john@contoso.com', phone: '+14255551234' },
  }),
  mapping: {
    name: 'sign_up',
    data: {
      map: {
        event_label: 'data.method',
        pid: { map: { em: 'user.email', ph: 'user.phone' } },
      },
    },
  },
  out: [
    [
      'window.UET.push',
      'event',
      'sign_up',
      {
        event_id: '0ffa5f136beed176',
        event_label: 'password',
        pid: { em: 'john@contoso.com', ph: '+14255551234' },
      },
    ],
  ],
};

/** Microsoft takes only revenue and currency beside an empty name, so no event_id. */
export const revenueWithoutAction: Flow.StepExample = {
  title: 'Revenue for a destination URL goal',
  description:
    'An empty name sends the revenue without an event action, for a conversion goal that counts by page address.',
  in: getEvent('order complete'),
  mapping: { name: '', data: { map: revenue } },
  out: [
    ['window.UET.push', 'event', '', { revenue_value: 462, currency: 'EUR' }],
  ],
};

export const unmappedEvent: Flow.StepExample = {
  title: 'Event without a rule',
  description:
    'An event without a rule is sent under its walkerOS name with its event id.',
  in: getEvent('product view'),
  out: [
    [
      'window.UET.push',
      'event',
      'product view',
      { event_id: 'db22fb16c70f663d' },
    ],
  ],
};

export const silentRule: Flow.StepExample = {
  public: false,
  description: 'A rule with silent: true sends no event.',
  in: getEvent('form submit'),
  mapping: { silent: true },
  out: [],
};

/** `consent.test.ts` shows the revocation of a tag that runs. */
export const consentRevoke: Flow.StepExample = {
  public: false,
  description:
    'For a destination with config.consent { marketing: true }, revoking marketing before any event went out makes no vendor call: there is no tag to tell yet.',
  command: 'consent',
  in: { marketing: false },
  config: { consent: { marketing: true } },
  out: [],
};

export const pageViewWithoutPath: Flow.StepExample = {
  public: false,
  description:
    'A page view without a page address, on the event and in the browser, fails with missing-input: Microsoft would drop it without a message.',
  in: createEvent({
    name: 'page view',
    id: '66666666ffffffff',
    source: { type: 'browser', platform: 'web' },
  }),
  out: [],
  outcome: { status: 'failed', code: 'missing-input' },
};

export const revenueWithoutValue: Flow.StepExample = {
  public: false,
  description:
    'An event with an empty name whose mapping resolves to nothing fails with missing-input: Microsoft would drop it without a message.',
  in: createEvent({
    name: 'order complete',
    id: '55555555eeeeeeee',
    data: {},
    user: {},
    globals: {},
    context: {},
    source: { type: 'browser', platform: 'web' },
  }),
  mapping: { name: '', data: { map: revenue } },
  out: [],
  outcome: { status: 'failed', code: 'missing-input' },
};
