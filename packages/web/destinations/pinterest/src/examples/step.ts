import type { Flow } from '@walkeros/core';
import { createEvent, getEvent } from '@walkeros/core';

/**
 * Output convention:
 *   - Single SDK call: out = [['window.pintrk', 'track', 'checkout', { ... }]]
 *   - Multiple SDK calls: out = [['window.pintrk', ...], ['window.pintrk', ...]]
 *   - Zero SDK calls: out = []
 */

/**
 * The tag's privacy options at init: the first-party switches on load, the
 * Limited Data Processing flag before the page call.
 */
export const initPrivacyOptions: Flow.StepExample = {
  title: 'Privacy options',
  description:
    "With settings.loadOptions switching off first-party cookies and localStorage and settings.ldp with the hashed state and country, init loads the tag with the switches and sets Pinterest's Limited Data Processing flag before the page call.",
  settings: {
    apiKey: '2612345678901',
    loadOptions: { fp_cookie: false, fp_localStorage: false },
    ldp: {
      st: '4b650e5c4785025dee7bd65e3c5c527356717d7a1c0bfef5b4ada8ca1e9cbe17',
      country:
        '9b202ecbc6d45c6d8901d989a918878397a3eb9d00e8f48022fc051b19d21a1d',
    },
  },
  out: [
    [
      'window.pintrk',
      'load',
      '2612345678901',
      { fp_cookie: false, fp_localStorage: false },
    ],
    [
      'window.pintrk',
      'set',
      {
        opt_out_type: 'LDP',
        st: '4b650e5c4785025dee7bd65e3c5c527356717d7a1c0bfef5b4ada8ca1e9cbe17',
        country:
          '9b202ecbc6d45c6d8901d989a918878397a3eb9d00e8f48022fc051b19d21a1d',
      },
    ],
    ['window.pintrk', 'page'],
  ],
};

/**
 * Default event forwarding - no rule. Without a mapping.name, the walkerOS
 * event name is forwarded as-is. Pinterest accepts it but won't match a
 * standard conversion event. event_id is auto-attached for deduplication.
 */
export const defaultForward: Flow.StepExample = {
  title: 'Default forward',
  description:
    'Without a mapping the walker event name is forwarded as-is to pintrk track with an event_id for dedup.',
  in: getEvent('page view', { timestamp: 1700000100000, id: 'ev-1700000100' }),
  mapping: undefined,
  out: [['window.pintrk', 'track', 'page view', { event_id: 'ev-1700000100' }]],
};

/**
 * Wildcard ignore pattern - the standard walkerOS way to suppress noisy
 * events. `mapping.ignore: true` at rule level produces zero SDK calls.
 */
export const wildcardIgnored: Flow.StepExample = {
  public: false,
  in: createEvent({ name: 'debug noise', timestamp: 1700000101000 }),
  mapping: { ignore: true },
  out: [],
};

/**
 * Standard Pinterest event rename via mapping.name. walkerOS "page view"
 * → Pinterest "pagevisit". The ONLY way to get Pinterest to recognize
 * a conversion event - the destination never auto-maps.
 */
export const pageViewRename: Flow.StepExample = {
  title: 'Page visit',
  description:
    'A mapping renames the walker event to the Pinterest standard pagevisit event for conversion tracking.',
  in: getEvent('page view', { timestamp: 1700000102000, id: 'ev-1700000102' }),
  mapping: { name: 'pagevisit' },
  out: [['window.pintrk', 'track', 'pagevisit', { event_id: 'ev-1700000102' }]],
};

/**
 * Search - walkerOS search submit → Pinterest "search" with search_query.
 * Illustrates single-field mapping.data resolution.
 */
export const siteSearch: Flow.StepExample = {
  title: 'Search',
  description:
    'A search submit fires Pinterest search with the search_query field resolved from event data.',
  in: createEvent({
    name: 'search submit',
    timestamp: 1700000103000,
    id: 'ev-1700000103',
    data: { term: 'leather jacket' },
  }),
  mapping: {
    name: 'search',
    data: {
      map: {
        search_query: 'data.term',
      },
    },
  },
  out: [
    [
      'window.pintrk',
      'track',
      'search',
      {
        search_query: 'leather jacket',
        event_id: 'ev-1700000103',
      },
    ],
  ],
};

/**
 * Single-product viewcontent.
 */
export const productViewContent: Flow.StepExample = {
  title: 'View content',
  description:
    'A product view fires Pinterest viewcontent with value, currency, and a single-item line_items array.',
  in: getEvent('product view', {
    timestamp: 1700000104000,
    id: 'ev-1700000104',
  }),
  mapping: {
    name: 'viewcontent',
    data: {
      map: {
        value: 'data.price',
        currency: { key: 'data.currency', value: 'EUR' },
        line_items: {
          set: [
            {
              map: {
                product_id: 'data.id',
                product_name: 'data.name',
                product_price: 'data.price',
              },
            },
          ],
        },
      },
    },
  },
  out: [
    [
      'window.pintrk',
      'track',
      'viewcontent',
      {
        value: 420,
        currency: 'EUR',
        line_items: [
          {
            product_id: 'ers',
            product_name: 'Everyday Ruck Snack',
            product_price: 420,
          },
        ],
        event_id: 'ev-1700000104',
      },
    ],
  ],
};

/**
 * Add-to-cart with an inline line_items array.
 */
export const productAddToCart: Flow.StepExample = {
  title: 'Add to cart',
  description:
    'A product add fires Pinterest addtocart with value, currency, and a single-item line_items array.',
  in: getEvent('product add', {
    timestamp: 1700000105000,
    id: 'ev-1700000105',
  }),
  mapping: {
    name: 'addtocart',
    data: {
      map: {
        value: 'data.price',
        order_quantity: { value: 1 },
        currency: { key: 'data.currency', value: 'EUR' },
        line_items: {
          set: [
            {
              map: {
                product_id: 'data.id',
                product_name: 'data.name',
                product_price: 'data.price',
                product_quantity: { value: 1 },
              },
            },
          ],
        },
      },
    },
  },
  out: [
    [
      'window.pintrk',
      'track',
      'addtocart',
      {
        value: 420,
        order_quantity: 1,
        currency: 'EUR',
        line_items: [
          {
            product_id: 'ers',
            product_name: 'Everyday Ruck Snack',
            product_price: 420,
            product_quantity: 1,
          },
        ],
        event_id: 'ev-1700000105',
      },
    ],
  ],
};

/**
 * Multi-product checkout - the canonical Pinterest ecommerce pattern.
 */
export const orderCompleteCheckout: Flow.StepExample = {
  title: 'Checkout',
  description:
    'A completed order fires Pinterest checkout with value, order_id, currency, and a nested line_items array.',
  in: getEvent('order complete', {
    timestamp: 1700000106000,
    id: 'ev-1700000106',
  }),
  mapping: {
    name: 'checkout',
    data: {
      map: {
        value: 'data.value',
        order_id: 'data.id',
        currency: { key: 'data.currency', value: 'EUR' },
        line_items: {
          loop: [
            'nested',
            {
              condition: (value: unknown) =>
                typeof value === 'object' &&
                value !== null &&
                'data' in value &&
                typeof value.data === 'object' &&
                value.data !== null &&
                'price' in value.data &&
                typeof value.data.price === 'number',
              map: {
                product_id: 'data.id',
                product_name: 'data.name',
                product_price: 'data.price',
                product_quantity: { value: 1 },
              },
            },
          ],
        },
      },
    },
  },
  out: [
    [
      'window.pintrk',
      'track',
      'checkout',
      {
        value: 462,
        order_id: '0rd3r1d',
        currency: 'EUR',
        line_items: [
          {
            product_id: 'ers',
            product_name: 'Everyday Ruck Snack',
            product_price: 420,
            product_quantity: 1,
          },
          {
            product_id: 'cc',
            product_name: 'Cool Cap',
            product_price: 42,
            product_quantity: 1,
          },
        ],
        event_id: 'ev-1700000106',
      },
    ],
  ],
};

/**
 * Lead conversion with per-event enhanced matching update.
 */
export const userLoginLead: Flow.StepExample = {
  title: 'Lead with matching',
  description:
    'A user login fires pintrk set for enhanced matching and then a lead conversion track call.',
  in: createEvent({
    name: 'user login',
    timestamp: 1700000107000,
    id: 'ev-1700000107',
    user: {
      id: 'usr_123',
      email: 'jane@example.com',
    },
  }),
  mapping: {
    name: 'lead',
    settings: {
      identify: {
        map: {
          em: 'user.email',
          external_id: 'user.id',
        },
      },
    },
    data: {
      map: {
        lead_type: { value: 'login' },
      },
    },
  },
  out: [
    [
      'window.pintrk',
      'set',
      { em: 'jane@example.com', external_id: 'usr_123' },
    ],
    [
      'window.pintrk',
      'track',
      'lead',
      {
        lead_type: 'login',
        event_id: 'ev-1700000107',
      },
    ],
  ],
};

/**
 * mapping.silent - processes side effects (identify set) but suppresses
 * the default pintrk('track', ...) call.
 */
export const identifyOnlySilent: Flow.StepExample = {
  title: 'Identify only',
  description:
    'A user identify fires pintrk set for enhanced matching without a track call via mapping silent.',
  in: createEvent({
    name: 'user identify',
    timestamp: 1700000108000,
    id: 'ev-1700000108',
    user: {
      id: 'usr_456',
      email: 'new@example.com',
    },
  }),
  mapping: {
    silent: true,
    settings: {
      identify: {
        map: {
          em: 'user.email',
          external_id: 'user.id',
        },
      },
    },
  },
  out: [
    ['window.pintrk', 'set', { em: 'new@example.com', external_id: 'usr_456' }],
  ],
};

/**
 * Consent revocation - walkerOS walker consent { marketing: false }.
 * The destination's on('consent') handler flips the runtime state flag
 * and stops calling pintrk('track', ...) for subsequent events.
 */
export const consentRevoke: Flow.StepExample = {
  public: false,
  description:
    'For a destination with config.consent { marketing: true }, revoking marketing makes no vendor call: the destination stops sending track calls itself.',
  command: 'consent',
  in: { marketing: false },
  out: [],
};

/**
 * Consent grant - explicit opt-in.
 */
export const consentGrant: Flow.StepExample = {
  public: false,
  description:
    'A grant of the required consent lets the destination send track calls again; Pinterest has no consent call to make.',
  command: 'consent',
  in: { marketing: true },
  out: [],
};

/** A silent rule sends no track call and no identity. */
export const silentRule: Flow.StepExample = {
  public: false,
  description: 'A rule with silent: true sends no pintrk track call.',
  in: createEvent({ name: 'page view', timestamp: 1700000109000 }),
  mapping: { silent: true },
  out: [],
};

/**
 * The silent identify rule of identifyOnlySilent on an identify without a user:
 * no identity resolves and the rule suppresses the track, so nothing is
 * sent. A declared skip: an unmet mapping, not a failure.
 */
export const identifyOnlySilentWithoutData: Flow.StepExample = {
  public: false,
  description:
    'A silent rule whose identify mapping finds no email or id sends nothing: an unmet mapping, not a failure, so the push returns normally.',
  in: { name: 'user identify', entity: 'user', action: 'identify' },
  mapping: identifyOnlySilent.mapping,
  out: [],
};
