import type { Flow, Mapping } from '@walkeros/core';
import { getEvent } from '@walkeros/core';

const INIT_DATE_MS = 1700000000000;
const INIT_DATE = new Date(INIT_DATE_MS);
const PROPERTY_ID = '80e1d6d0-560d-419f-ac2a-fe9281e93386';
const SERVER_CONTAINER_URL =
  'https://global.t.d8a.tech/80e1d6d0-560d-419f-ac2a-fe9281e93386/d/c';

export const init: Flow.StepExample = {
  title: 'Initialization',
  description:
    "The destination installs d8a and configures a property with its server container URL, with d8a's own site search, outbound click and file download tracking off.",
  settings: {
    property_id: PROPERTY_ID,
    server_container_url: SERVER_CONTAINER_URL,
  },
  out: [
    ['window.d8a', 'js', INIT_DATE],
    [
      'window.d8a',
      'config',
      PROPERTY_ID,
      {
        site_search_enabled: false,
        outbound_clicks_enabled: false,
        file_downloads_enabled: false,
        server_container_url: SERVER_CONTAINER_URL,
      },
    ],
  ],
};

export const pageView: Flow.StepExample = {
  title: 'Page view',
  description:
    'A page view event is forwarded as a d8a page_view event with its title, and the page URL from the event source.',
  in: getEvent('page view', {
    timestamp: 1700000300000,
    source: {
      type: 'browser',
      schema: '4',
      url: 'https://www.example.com/docs/',
    },
  }),
  mapping: { data: { map: { page_title: 'data.title' } } },
  out: [
    [
      'window.d8a',
      'event',
      'page_view',
      {
        page_title: 'walkerOS documentation',
        page_location: 'https://www.example.com/docs/',
        send_to: PROPERTY_ID,
      },
    ],
  ],
};

/** The add to cart rule: the value is the price times the quantity. */
const addToCartRule: Mapping.Rule = {
  name: 'add_to_cart',
  include: ['data'],
  data: {
    map: {
      currency: { value: 'EUR', key: 'data.currency' },
      value: {
        fn: (event: unknown) => {
          const data =
            typeof event === 'object' &&
            event !== null &&
            'data' in event &&
            typeof event.data === 'object' &&
            event.data !== null
              ? event.data
              : {};
          const price =
            'price' in data && typeof data.price === 'number'
              ? data.price
              : undefined;
          const quantity =
            'quantity' in data && typeof data.quantity === 'number'
              ? data.quantity
              : 1;
          return price === undefined ? undefined : price * quantity;
        },
      },
      items: {
        loop: [
          'this',
          {
            map: {
              item_id: 'data.id',
              item_variant: 'data.color',
              price: 'data.price',
              quantity: { value: 1, key: 'data.quantity' },
            },
          },
        ],
      },
    },
  },
};

const productAdd = getEvent('product add', { timestamp: 1700000301000 });

export const addToCart: Flow.StepExample = {
  title: 'Add to cart',
  description:
    'A product add event is mapped to the d8a add_to_cart event with item details, the item price and the value, the price times the quantity (1 when the event has none).',
  in: productAdd,
  mapping: addToCartRule,
  out: [
    [
      'window.d8a',
      'event',
      'add_to_cart',
      {
        currency: 'EUR',
        value: 420,
        items: [
          { item_id: 'ers', item_variant: 'black', price: 420, quantity: 1 },
        ],
        data_id: 'ers',
        data_name: 'Everyday Ruck Snack',
        data_color: 'black',
        data_size: 'l',
        data_price: 420,
        data_quantity: 1,
        data_currency: 'EUR',
        send_to: PROPERTY_ID,
      },
    ],
  ],
};

/** Two units of one product: the value is twice the price. */
export const addToCartTwoUnits: Flow.StepExample = {
  public: false,
  description:
    'A product add of two units sends the price times two as the add_to_cart value.',
  in: getEvent('product add', {
    timestamp: 1700000301000,
    data: { ...productAdd.data, quantity: 2 },
  }),
  mapping: addToCartRule,
  out: [
    [
      'window.d8a',
      'event',
      'add_to_cart',
      {
        currency: 'EUR',
        value: 840,
        items: [
          { item_id: 'ers', item_variant: 'black', price: 420, quantity: 2 },
        ],
        data_id: 'ers',
        data_name: 'Everyday Ruck Snack',
        data_color: 'black',
        data_size: 'l',
        data_price: 420,
        data_quantity: 2,
        data_currency: 'EUR',
        send_to: PROPERTY_ID,
      },
    ],
  ],
};

export const purchase: Flow.StepExample = {
  title: 'Purchase',
  description:
    'An order complete event is mapped to the d8a purchase event with transaction details and nested product items.',
  in: getEvent('order complete', { timestamp: 1700000302000 }),
  mapping: {
    name: 'purchase',
    include: ['data', 'context'],
    data: {
      map: {
        transaction_id: 'data.id',
        value: 'data.value',
        tax: 'data.tax',
        shipping: 'data.shipping',
        currency: { key: 'data.currency', value: 'EUR' },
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
                item_id: 'data.id',
                item_name: 'data.name',
                price: 'data.price',
                quantity: { key: 'data.quantity', value: 1 },
              },
            },
          ],
        },
      },
    },
  },
  out: [
    [
      'window.d8a',
      'event',
      'purchase',
      {
        transaction_id: '0rd3r1d',
        value: 462,
        tax: 73.76,
        shipping: 5.22,
        currency: 'EUR',
        items: [
          {
            item_id: 'ers',
            item_name: 'Everyday Ruck Snack',
            price: 420,
            quantity: 1,
          },
          { item_id: 'cc', item_name: 'Cool Cap', price: 42, quantity: 1 },
        ],
        data_id: '0rd3r1d',
        data_currency: 'EUR',
        data_value: 462,
        data_tax: 73.76,
        data_shipping: 5.22,
        data_total: 467.22,
        context_shopping: 'complete',
        send_to: PROPERTY_ID,
      },
    ],
  ],
};

export const consentMode: Flow.StepExample = {
  title: 'Consent mode',
  description:
    'A walker consent command updates d8a using gtag consent mode parameters.',
  command: 'consent',
  in: { marketing: true, analytics: true },
  out: [
    [
      'window.d8a',
      'consent',
      'default',
      {
        ad_storage: 'denied',
        ad_user_data: 'denied',
        ad_personalization: 'denied',
        analytics_storage: 'denied',
      },
    ],
    [
      'window.d8a',
      'consent',
      'update',
      {
        ad_storage: 'granted',
        ad_user_data: 'granted',
        ad_personalization: 'granted',
        analytics_storage: 'granted',
      },
    ],
  ],
};

/** A silent rule sends no d8a event. */
export const silentRule: Flow.StepExample = {
  public: false,
  description: 'A rule with silent: true sends no d8a event.',
  in: getEvent('page view', { timestamp: 1700000302000 }),
  mapping: { silent: true },
  out: [],
};
