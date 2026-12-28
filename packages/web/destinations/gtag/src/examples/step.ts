import type { Flow } from '@walkeros/core';
import { createEvent, getEvent } from '@walkeros/core';

// Build-time version define. The collector stamps source.release with this on
// push, so the include-all expectation below must track it rather than a
// literal, else it breaks whenever the fixed version group is bumped (release).
declare const __VERSION__: string;

/**
 * gtag step examples. The four standard events are the GA4 recommended
 * events from Google's reference. Each example carries the settings of the
 * tools it shows; each out is the call recorded on `window.gtag` or
 * `window.dataLayer.push`.
 *
 * Functions in mappings are published as source code, so they must not use
 * imported helpers.
 */

const ga4 = { measurementId: 'G-XXXXXXXXXX', pageview: false };
const ads = { conversionId: 'AW-123456789', currency: 'EUR' };
const floodlight = { advertiserId: 'DC-1234567' };

/** GA4's ecommerce data of one product: value is price times quantity. */
const productData = {
  map: {
    currency: { key: 'data.currency', value: 'EUR' },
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
            item_name: 'data.name',
            item_variant: 'data.color',
            price: 'data.price',
            quantity: { key: 'data.quantity', value: 1 },
          },
        },
      ],
    },
  },
};

/**
 * GA4 destination bootstrap: configures the measurementId. gtag already
 * exists here, so no `js` is sent.
 */
export const ga4Init: Flow.StepExample = {
  title: 'GA4 init',
  description:
    'Configures a GA4 property with pageview false, so gtag sends no page_view of its own next to the walkerOS page view.',
  settings: { ga4 },
  out: [['window.gtag', 'config', 'G-XXXXXXXXXX', { send_page_view: false }]],
};

/**
 * The privacy settings go out as gtag set calls before any config, as
 * Google requires.
 */
export const privacyInit: Flow.StepExample = {
  title: 'Privacy settings',
  description:
    'ads_data_redaction and url_passthrough are each set before the GA4 config.',
  settings: { ga4, ads_data_redaction: true, url_passthrough: true },
  out: [
    ['window.gtag', 'set', 'ads_data_redaction', true],
    ['window.gtag', 'set', 'url_passthrough', true],
    ['window.gtag', 'config', 'G-XXXXXXXXXX', { send_page_view: false }],
  ],
};

/**
 * Google Ads destination bootstrap.
 * Initializes gtag infrastructure and configures the Ads conversionId.
 */
export const adsInit: Flow.StepExample = {
  title: 'Google Ads init',
  description:
    'Configures a Google Ads account via its conversionId. gtag already exists here, so no `js` is sent.',
  settings: { ads },
  out: [['window.gtag', 'config', 'AW-123456789']],
};

/** Floodlight destination bootstrap: one config per advertiser. */
export const floodlightInit: Flow.StepExample = {
  title: 'Floodlight init',
  description:
    'Configures a Floodlight advertiser. gtag already exists here, so no `js` is sent.',
  settings: { floodlight },
  out: [['window.gtag', 'config', 'DC-1234567', { groups: 'floodlight' }]],
};

/**
 * GTM destination bootstrap.
 * Loads the container and pushes the gtm.js start event.
 */
export const gtmInit: Flow.StepExample = {
  title: 'GTM init',
  description:
    'With script loading enabled the destination initializes the dataLayer, pushes the gtm.js start event, and loads the GTM container.',
  settings: {
    gtm: { containerId: 'GTM-XXXXXXX' },
  },
  config: {
    loadScript: true,
  },
  out: [
    [
      'window.dataLayer.push',
      {
        'gtm.start': 1700000000000,
        event: 'gtm.js',
      },
    ],
  ],
};

export const pageView: Flow.StepExample = {
  title: 'Page view',
  description:
    'A page view becomes the GA4 page_view event; gtag adds the page location and title itself, and pageview false keeps it from counting twice.',
  settings: { ga4 },
  in: getEvent('page view'),
  out: [['window.gtag', 'event', 'page_view', { send_to: 'G-XXXXXXXXXX' }]],
};

export const productView: Flow.StepExample = {
  title: 'View item',
  description:
    'A product view becomes the GA4 view_item event with currency, value and the product as its one item.',
  settings: { ga4 },
  in: getEvent('product view'),
  mapping: { name: 'view_item', data: productData },
  out: [
    [
      'window.gtag',
      'event',
      'view_item',
      {
        currency: 'EUR',
        value: 420,
        items: [
          {
            item_id: 'ers',
            item_name: 'Everyday Ruck Snack',
            item_variant: 'black',
            price: 420,
            quantity: 1,
          },
        ],
        send_to: 'G-XXXXXXXXXX',
      },
    ],
  ],
};

/**
 * Google Ads beside GA4 converts only for a rule with an ads.label: a rule
 * named for GA4 sends the GA4 event alone.
 */
export const ga4OnlyRuleWithAds: Flow.StepExample = {
  public: false,
  title: 'GA4 rule beside Google Ads',
  description:
    'With GA4 and Google Ads configured, a product view named view_item without ads.label sends only the GA4 event, no conversion.',
  settings: { ga4, ads },
  in: getEvent('product view'),
  mapping: { name: 'view_item', data: productData },
  out: [
    [
      'window.gtag',
      'event',
      'view_item',
      {
        currency: 'EUR',
        value: 420,
        items: [
          {
            item_id: 'ers',
            item_name: 'Everyday Ruck Snack',
            item_variant: 'black',
            price: 420,
            quantity: 1,
          },
        ],
        send_to: 'G-XXXXXXXXXX',
      },
    ],
  ],
};

export const addToCart: Flow.StepExample = {
  title: 'Add to cart',
  description:
    'A product add becomes the GA4 add_to_cart event with currency, the added product as its item and value, its price times its quantity (1 when the event has none).',
  settings: { ga4 },
  in: getEvent('product add'),
  mapping: { name: 'add_to_cart', data: productData },
  out: [
    [
      'window.gtag',
      'event',
      'add_to_cart',
      {
        currency: 'EUR',
        value: 420,
        items: [
          {
            item_id: 'ers',
            item_name: 'Everyday Ruck Snack',
            item_variant: 'black',
            price: 420,
            quantity: 1,
          },
        ],
        send_to: 'G-XXXXXXXXXX',
      },
    ],
  ],
};

/** Two units added: value is twice the price. */
export const addToCartTwoUnits: Flow.StepExample = {
  public: false,
  title: 'Add to cart, two units',
  description:
    'A product add with quantity 2 sends add_to_cart with value 840, the price times the quantity.',
  settings: { ga4 },
  in: getEvent('product add', {
    data: {
      id: 'ers',
      name: 'Everyday Ruck Snack',
      color: 'black',
      size: 'l',
      price: 420,
      currency: 'EUR',
      quantity: 2,
    },
  }),
  mapping: { name: 'add_to_cart', data: productData },
  out: [
    [
      'window.gtag',
      'event',
      'add_to_cart',
      {
        currency: 'EUR',
        value: 840,
        items: [
          {
            item_id: 'ers',
            item_name: 'Everyday Ruck Snack',
            item_variant: 'black',
            price: 420,
            quantity: 2,
          },
        ],
        send_to: 'G-XXXXXXXXXX',
      },
    ],
  ],
};

export const purchase: Flow.StepExample = {
  title: 'Purchase',
  description:
    'An order complete becomes the GA4 purchase event with transaction id, value, tax, shipping, currency and one item per product.',
  settings: { ga4 },
  in: getEvent('order complete'),
  mapping: {
    name: 'purchase',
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
                item_variant: 'data.color',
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
      'window.gtag',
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
            item_variant: 'black',
            price: 420,
            quantity: 1,
          },
          { item_id: 'cc', item_name: 'Cool Cap', price: 42, quantity: 1 },
        ],
        send_to: 'G-XXXXXXXXXX',
      },
    ],
  ],
};

/**
 * Consent Mode v2 with marketing + analytics granted.
 *
 * Uses the `command: 'consent'` field to route `in` through the
 * `elb('walker consent', in)` handler rather than pushing it as an event.
 * The default consent mapping is:
 *   marketing → ad_storage, ad_user_data, ad_personalization
 *   analytics → analytics_storage
 */
export const consentModeV2: Flow.StepExample = {
  title: 'Consent Mode v2',
  description:
    'A walker consent command with marketing and analytics granted updates gtag Consent Mode v2 parameters. Without config.consent, as here, the first consent command sends the denied default before the update; with config.consent, the denied default goes out before config, as the destination starts.',
  command: 'consent',
  in: { marketing: true, analytics: true },
  out: [
    // First consent call sets default to denied for all mapped parameters.
    [
      'window.gtag',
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
      'window.gtag',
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

/**
 * Google Ads conversion tracking: a rule with ads.label sends
 * gtag('event', 'conversion', { send_to, transaction_id, currency, ...data }).
 */
export const googleAdsConversion: Flow.StepExample = {
  public: false,
  title: 'Ads conversion',
  description:
    'An order complete event is sent as a Google Ads conversion with a configured label, the order id as transaction_id and the order value.',
  settings: { ads },
  in: getEvent('order complete'),
  mapping: {
    settings: {
      ads: { label: 'PURCHASE_CONV' },
    },
    data: {
      map: {
        transaction_id: 'data.id',
        value: 'data.value',
      },
    },
  },
  out: [
    [
      'window.gtag',
      'event',
      'conversion',
      {
        send_to: 'AW-123456789/PURCHASE_CONV',
        transaction_id: '0rd3r1d',
        currency: 'EUR',
        value: 462,
      },
    ],
  ],
};

/** A mapped send_to replaces the one built from conversionId and label. */
export const googleAdsTwoLabels: Flow.StepExample = {
  public: false,
  title: 'Ads conversion under two labels',
  description:
    'An order complete event counts for two conversion actions with the same value: the mapped send_to lists both labels.',
  settings: { ads },
  in: getEvent('order complete'),
  mapping: {
    settings: {
      ads: { label: 'PURCHASE_CONV' },
    },
    data: {
      map: {
        send_to: {
          set: [
            { value: 'AW-123456789/PURCHASE_CONV' },
            { value: 'AW-123456789/SECOND_CONV' },
          ],
        },
        transaction_id: 'data.id',
        value: 'data.value',
      },
    },
  },
  out: [
    [
      'window.gtag',
      'event',
      'conversion',
      {
        send_to: ['AW-123456789/PURCHASE_CONV', 'AW-123456789/SECOND_CONV'],
        transaction_id: '0rd3r1d',
        currency: 'EUR',
        value: 462,
      },
    ],
  ],
};

/** Google reads the products only from an event named purchase. */
export const googleAdsCartData: Flow.StepExample = {
  public: false,
  title: 'Ads conversion with cart data',
  description:
    'An order complete event is sent to Google Ads as a purchase with the products of the order and the Merchant Center ID.',
  settings: { ads },
  in: getEvent('order complete'),
  mapping: {
    settings: {
      ads: { label: 'PURCHASE_CONV', purchase: true },
    },
    data: {
      map: {
        transaction_id: 'data.id',
        value: 'data.value',
        aw_merchant_id: { value: 98765 },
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
      'window.gtag',
      'event',
      'purchase',
      {
        send_to: 'AW-123456789/PURCHASE_CONV',
        transaction_id: '0rd3r1d',
        currency: 'EUR',
        value: 462,
        aw_merchant_id: 98765,
        items: [
          { id: 'ers', price: 420, quantity: 1 },
          { id: 'cc', price: 42, quantity: 1 },
        ],
      },
    ],
  ],
};

/**
 * Google Ads conversion with Enhanced Conversions: the destination resolves
 * each enhancedConversions mapping value and calls
 * gtag('set', 'user_data', {...}) before every conversion, after it cleared
 * what the last conversion set.
 */
export const adsEnhancedConversions: Flow.StepExample = {
  public: false,
  title: 'Enhanced conversions',
  description:
    'enhancedConversions maps event fields into a gtag set user_data call sent immediately before the conversion event.',
  settings: {
    ads: {
      ...ads,
      enhancedConversions: { email: 'user.email', phone_number: 'user.phone' },
    },
  },
  in: getEvent('order complete', {
    data: {
      id: '0rd3r1d',
      currency: 'EUR',
      value: 462,
      tax: 73.76,
      shipping: 5.22,
      total: 467.22,
    },
    user: { email: 'buyer@example.com', phone: '+1234567890' },
  }),
  mapping: {
    settings: {
      ads: { label: 'PURCHASE_EC2' },
    },
    data: {
      map: {
        transaction_id: 'data.id',
        value: 'data.value',
      },
    },
  },
  out: [
    ['window.gtag', 'set', { user_data: null }],
    [
      'window.gtag',
      'set',
      'user_data',
      {
        email: 'buyer@example.com',
        phone_number: '+1234567890',
      },
    ],
    [
      'window.gtag',
      'event',
      'conversion',
      {
        send_to: 'AW-123456789/PURCHASE_EC2',
        transaction_id: '0rd3r1d',
        currency: 'EUR',
        value: 462,
      },
    ],
  ],
};

/** Floodlight counts by the address in send_to, the event name plays no part. */
export const floodlightPageView: Flow.StepExample = {
  public: false,
  title: 'Floodlight page view',
  description:
    'A page view counts for a Floodlight activity with the standard method and carries the page group as the custom variable u1.',
  settings: { floodlight },
  in: getEvent('page view'),
  mapping: {
    settings: { floodlight: { activity: 'views/allpa0+standard' } },
    data: { map: { u1: 'globals.pagegroup' } },
  },
  out: [
    [
      'window.gtag',
      'event',
      'floodlight',
      { send_to: 'DC-1234567/views/allpa0+standard', u1: 'docs' },
    ],
  ],
};

/** Floodlight has no currency, so it travels as a custom variable. */
export const floodlightSale: Flow.StepExample = {
  public: false,
  title: 'Floodlight sale',
  description:
    'An order complete event is counted as a sale with its value and order id, and the currency goes along as the custom variable u1.',
  settings: { floodlight },
  in: getEvent('order complete'),
  mapping: {
    settings: { floodlight: { activity: 'sales/purch0+transactions' } },
    data: {
      map: {
        value: 'data.value',
        transaction_id: 'data.id',
        u1: 'data.currency',
      },
    },
  },
  out: [
    [
      'window.gtag',
      'event',
      'floodlight',
      {
        send_to: 'DC-1234567/sales/purch0+transactions',
        value: 462,
        transaction_id: '0rd3r1d',
        u1: 'EUR',
      },
    ],
  ],
};

export const floodlightSaleFromDataLayer: Flow.StepExample = {
  public: false,
  title: 'Floodlight sale from the dataLayer',
  description:
    'A purchase the shop pushes to the dataLayer, as the dataLayer source captures it, is counted as a sale.',
  settings: { floodlight },
  in: createEvent({
    name: 'dataLayer purchase',
    id: '44444444dddddddd',
    data: {
      ecommerce: { transaction_id: 'T12345', value: 25.42, currency: 'EUR' },
    },
    source: {
      type: 'dataLayer',
      platform: 'web',
      url: 'https://www.example.com/thanks',
    },
  }),
  mapping: {
    settings: { floodlight: { activity: 'sales/purch0+transactions' } },
    data: {
      map: {
        value: 'data.ecommerce.value',
        transaction_id: 'data.ecommerce.transaction_id',
      },
    },
  },
  out: [
    [
      'window.gtag',
      'event',
      'floodlight',
      {
        send_to: 'DC-1234567/sales/purch0+transactions',
        value: 25.42,
        transaction_id: 'T12345',
      },
    ],
  ],
};

export const floodlightSeveralActivities: Flow.StepExample = {
  public: false,
  title: 'One event for several activities',
  description:
    'A form submit event counts for two Floodlight activities, each with its own counting method.',
  settings: { floodlight },
  in: getEvent('form submit'),
  mapping: {
    settings: {
      floodlight: {
        activity: ['leads/formu0+unique', 'retar/allfo0+standard'],
      },
    },
    data: { map: { u2: 'data.name' } },
  },
  out: [
    [
      'window.gtag',
      'event',
      'floodlight',
      {
        send_to: [
          'DC-1234567/leads/formu0+unique',
          'DC-1234567/retar/allfo0+standard',
        ],
        u2: 'contact',
      },
    ],
  ],
};

export const floodlightPerSession: Flow.StepExample = {
  public: false,
  title: 'One count per session',
  description:
    'With the per_session method the session id of the walkerOS event tells Google which visit it belongs to.',
  settings: { floodlight },
  in: getEvent('page view'),
  mapping: {
    settings: { floodlight: { activity: 'visit/sessi0+per_session' } },
  },
  out: [
    [
      'window.gtag',
      'event',
      'floodlight',
      {
        send_to: 'DC-1234567/visit/sessi0+per_session',
        session_id: 's3ss10n',
      },
    ],
  ],
};

/** On the event itself, so no other gtag tool on the page gets the data. */
export const floodlightEnhancedConversions: Flow.StepExample = {
  public: false,
  title: 'Floodlight enhanced conversions',
  description:
    'enhancedConversions maps event fields to user_data on the Floodlight event; an order without an id counts by its event id.',
  settings: {
    floodlight: {
      ...floodlight,
      enhancedConversions: { email: 'user.email', phone_number: 'user.phone' },
    },
  },
  in: getEvent('order complete', {
    id: 'ev1700000108',
    user: { email: 'buyer@example.com', phone: '+1234567890' },
  }),
  mapping: {
    settings: { floodlight: { activity: 'sales/purch0+transactions' } },
    data: { map: { value: 'data.value' } },
  },
  out: [
    [
      'window.gtag',
      'event',
      'floodlight',
      {
        send_to: 'DC-1234567/sales/purch0+transactions',
        user_data: { email: 'buyer@example.com', phone_number: '+1234567890' },
        value: 462,
        transaction_id: 'ev1700000108',
      },
    ],
  ],
};

/** Every event Floodlight gets counts, so an unmapped one is never sent. */
export const floodlightUnmapped: Flow.StepExample = {
  public: false,
  title: 'Event without an activity',
  description:
    'A rule without floodlight.activity sends nothing to Floodlight, also when it has a name.',
  settings: { floodlight },
  in: getEvent('product view'),
  mapping: { name: 'view_item' },
  out: [],
};

/**
 * GTM dataLayer push: window.dataLayer.push({ event: mappedName, ...mappedData }),
 * after a push that clears each object or array key, as GTM merges them.
 */
export const gtmDataLayerPush: Flow.StepExample = {
  public: false,
  title: 'GTM dataLayer push',
  description:
    'A product view is pushed to window.dataLayer for GTM as view_item with its ecommerce object, after a push that clears the previous ecommerce.',
  settings: { gtm: { containerId: 'GTM-XXXXXXX' } },
  in: getEvent('product view'),
  mapping: {
    name: 'view_item',
    settings: {
      gtm: {},
    },
    data: {
      map: {
        ecommerce: productData,
      },
    },
  },
  out: [
    ['window.dataLayer.push', { ecommerce: null }],
    [
      'window.dataLayer.push',
      {
        event: 'view_item',
        ecommerce: {
          currency: 'EUR',
          value: 420,
          items: [
            {
              item_id: 'ers',
              item_name: 'Everyday Ruck Snack',
              item_variant: 'black',
              price: 420,
              quantity: 1,
            },
          ],
        },
      },
    ],
  ],
};

/**
 * GA4 event flattening selected event sections into prefixed params.
 * Each listed section (data, context, globals, user, source, event) is
 * flattened into params like data_*, context_*, user_*, etc.
 * The `version` section is intentionally omitted - version_source is baked
 * in at build time from @walkeros/core's package.json, so asserting on it
 * would couple the fixture to the release version.
 */
export const ga4WithIncludeAll: Flow.StepExample = {
  public: false,
  title: 'GA4 include all',
  description:
    'Include flattens every event section into prefixed GA4 params, exposing data, context, user, source, and event fields.',
  settings: { ga4 },
  in: getEvent('page view', {
    id: 'ev-1700000106',
    timestamp: 1700000106000,
    source: {
      type: 'collector',
      schema: '4',
      count: 1,
      trace: '1700000106abcdef1700000106abcdef',
    },
  }),
  mapping: {
    include: ['data', 'context', 'globals', 'user', 'source', 'event'],
  },
  out: [
    [
      'window.gtag',
      'event',
      'page_view',
      {
        // data_* params from event.data
        data_domain: 'www.example.com',
        data_title: 'walkerOS documentation',
        data_referrer: 'https://www.walkeros.io/',
        data_search: '?foo=bar',
        data_hash: '#hash',
        data_id: '/docs/',
        // context_* params from event.context
        context_dev: 'test',
        // globals_* params from event.globals
        globals_pagegroup: 'docs',
        // user_* params from event.user. GA4 reserves `user_id` for identity
        // set via gtag config; it is sent as mapped, with a WARN naming it.
        user_id: 'us3r',
        user_device: 'c00k13',
        user_session: 's3ss10n',
        // source_* params from event.source
        source_type: 'collector',
        source_schema: '4',
        source_count: 1,
        source_trace: '1700000106abcdef1700000106abcdef',
        source_release_default: __VERSION__,
        // event_* params from event properties
        event_entity: 'page',
        event_action: 'view',
        event_trigger: 'load',
        event_id: 'ev-1700000106',
        event_name: 'page view',
        event_timestamp: 1700000106000,
        event_timing: 3.14,
        // send_to is always set for GA4
        send_to: 'G-XXXXXXXXXX',
      },
    ],
  ],
};

/**
 * One event pushed to GA4 + Ads + GTM simultaneously, with all three tools
 * in the settings. The out is a flat array of all observable calls in
 * execution order:
 *
 * - GA4: gtag('event', eventName, { ...params, send_to })
 * - Ads: gtag('event', 'conversion', { send_to, transaction_id, currency, ...data }),
 *   transaction_id being the event id where the rule maps none
 * - GTM: window.dataLayer.push({ event: eventName, ...data })
 */
export const multipleToolsSimultaneous: Flow.StepExample = {
  public: false,
  title: 'Multi-tool push',
  description:
    'A single order event fans out to GA4, Google Ads, and GTM from one mapping rule with per-tool settings.',
  settings: { ga4, ads, gtm: { containerId: 'GTM-XXXXXXX' } },
  in: getEvent('order complete', { id: 'ev-1700000107' }),
  mapping: {
    name: 'purchase',
    include: ['data'],
    settings: {
      ga4: {},
      ads: { label: 'PURCHASE_CONV' },
      gtm: {},
    },
    data: {
      map: {
        value: 'data.value',
        currency: { key: 'data.currency', value: 'EUR' },
      },
    },
  },
  out: [
    [
      'window.gtag',
      'event',
      'purchase',
      {
        value: 462,
        currency: 'EUR',
        // include: ['data'] flattens data as prefixed params.
        data_id: '0rd3r1d',
        data_currency: 'EUR',
        data_value: 462,
        data_tax: 73.76,
        data_shipping: 5.22,
        data_total: 467.22,
        send_to: 'G-XXXXXXXXXX',
      },
    ],
    [
      'window.gtag',
      'event',
      'conversion',
      {
        send_to: 'AW-123456789/PURCHASE_CONV',
        transaction_id: 'ev-1700000107',
        currency: 'EUR',
        value: 462,
        data_id: '0rd3r1d',
        data_currency: 'EUR',
        data_value: 462,
        data_tax: 73.76,
        data_shipping: 5.22,
        data_total: 467.22,
      },
    ],
    [
      'window.dataLayer.push',
      {
        event: 'purchase',
        value: 462,
        currency: 'EUR',
        data_id: '0rd3r1d',
        data_currency: 'EUR',
        data_value: 462,
        data_tax: 73.76,
        data_shipping: 5.22,
        data_total: 467.22,
      },
    ],
  ],
};

/**
 * GA4's documented debug switch: debug_mode true on the event (gtag answers
 * nothing; the event shows in DebugView and is recorded as usual).
 */
export const testModeAnswer: Flow.StepExample = {
  public: false,
  title: 'Test mode',
  description:
    'With ga4.debug on, every GA4 event carries debug_mode: true; GA4 records it and also shows it in DebugView. The push counts as done.',
  settings: { ga4: { ...ga4, debug: true } },
  in: getEvent('page view'),
  out: [
    [
      'window.gtag',
      'event',
      'page_view',
      { send_to: 'G-XXXXXXXXXX', debug_mode: true },
    ],
  ],
};

/** A silent rule sends none of the default gtag or dataLayer calls. */
export const silentRule: Flow.StepExample = {
  public: false,
  description:
    'A rule with silent: true sends no GA4 event, no Ads conversion and no GTM push.',
  in: getEvent('page view'),
  mapping: { silent: true },
  out: [],
};

/**
 * A revocation updates Consent Mode: with config.consent { marketing: true },
 * granted first, revoking marketing denies the ad parameters the default
 * mapping assigns to it.
 */
export const consentRevoke: Flow.StepExample = {
  public: false,
  description:
    'Revoking marketing updates gtag Consent Mode v2 with the ad parameters denied.',
  command: 'consent',
  in: { marketing: false },
  out: [
    [
      'window.gtag',
      'consent',
      'update',
      {
        ad_storage: 'denied',
        ad_user_data: 'denied',
        ad_personalization: 'denied',
      },
    ],
  ],
};
