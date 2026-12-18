import type { Flow, WalkerOS } from '@walkeros/core';
import { createEvent, getEvent } from '@walkeros/core';
import type { Config, Settings } from '../types';

/**
 * Default event forwarding -- every walkerOS event becomes
 * FullStory('trackEvent', { name, properties }). No mapping rule needed.
 */
export const defaultEventForwarding: Flow.StepExample<Partial<Settings>> = {
  title: 'Default event',
  description:
    'A walker event becomes a FullStory trackEvent call with the event name and empty properties.',
  in: getEvent('product view', { timestamp: 1700000100000 }),
  out: [['fullstory.trackEvent', { name: 'product view', properties: {} }]],
};

/**
 * Wildcard ignore -- the event matches a mapping rule with ignore: true.
 * The destination fires zero SDK calls.
 */
export const wildcardIgnored: Flow.StepExample<Partial<Settings>> = {
  public: false,
  in: createEvent({ name: 'debug noise', timestamp: 1700000101000 }),
  mapping: { ignore: true },
  out: [],
};

/**
 * FullStory's order event: orderId and a products array, which FullStory
 * splits into Product Purchased events with a computed revenue.
 */
const orderCompletedData = {
  map: {
    orderId: 'data.id',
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
            productId: 'data.id',
            price: 'data.price',
            quantity: { key: 'data.quantity', value: 1 },
          },
        },
      ],
    },
  },
};

const orderCompletedProperties = {
  orderId: '0rd3r1d',
  products: [
    { productId: 'ers', price: 420, quantity: 1 },
    { productId: 'cc', price: 42, quantity: 1 },
  ],
};

/**
 * Event name mapping -- mapping.name renames the walkerOS event for FullStory
 * and mapping.data gives it FullStory's order properties.
 */
export const mappedEventName: Flow.StepExample<Partial<Settings>> = {
  title: 'Order Completed',
  description:
    "An order complete becomes FullStory's Order Completed event with orderId and a products array, which FullStory splits into Product Purchased events with their revenue.",
  in: getEvent('order complete', { timestamp: 1700000102000 }),
  mapping: {
    name: 'Order Completed',
    data: orderCompletedData,
  },
  out: [
    [
      'fullstory.trackEvent',
      { name: 'Order Completed', properties: orderCompletedProperties },
    ],
  ],
};

/**
 * Per-event identify via mapping.settings.identify.
 * Resolves { uid, properties } and calls FullStory('setIdentity', ...).
 * Then fires the default trackEvent.
 */
export const userLoginIdentify: Flow.StepExample<Partial<Settings>> = {
  title: 'User login identify',
  description:
    'A user login fires FullStory setIdentity with uid and profile properties before tracking the event.',
  in: createEvent({
    name: 'user login',
    timestamp: 1700000103000,
    user: { id: 'u-123', name: 'Jane Doe' },
  }),
  mapping: {
    settings: {
      identify: {
        map: {
          uid: 'user.id',
          properties: {
            map: {
              displayName: 'user.name',
            },
          },
        },
      },
    },
  },
  out: [
    [
      'fullstory.setIdentity',
      {
        uid: 'u-123',
        properties: { displayName: 'Jane Doe' },
      },
    ],
    ['fullstory.trackEvent', { name: 'user login', properties: {} }],
  ],
};

/**
 * Destination-level settings.identify -- fires setIdentity once per person.
 * Uses user.id from the standard getEvent fixture.
 */
export const destinationLevelIdentify: Flow.StepExample<Partial<Settings>> = {
  title: 'Destination identify',
  description:
    "With settings.identify mapping uid to 'user.id', the destination fires FullStory setIdentity before the track call, once per person: an unchanged identity is not sent again.",
  in: getEvent('page view', { timestamp: 1700000104000 }),
  settings: {
    identify: {
      map: {
        uid: 'user.id',
      },
    },
  },
  out: [
    ['fullstory.setIdentity', { uid: 'us3r' }],
    ['fullstory.trackEvent', { name: 'page view', properties: {} }],
  ],
};

/**
 * User properties via mapping.settings.set with default setType ('user').
 * Calls FullStory('setProperties', { type: 'user', properties }).
 */
export const setUserProperties: Flow.StepExample<Partial<Settings>> = {
  title: 'Set user properties',
  description:
    'A user login sets a lasting user-level FullStory property, the plan, alongside the tracked event.',
  in: getEvent('user login', { timestamp: 1700000105000 }),
  mapping: {
    settings: {
      set: {
        map: {
          plan: { value: 'premium' },
        },
      },
    },
  },
  out: [
    [
      'fullstory.setProperties',
      { type: 'user', properties: { plan: 'premium' } },
    ],
    ['fullstory.trackEvent', { name: 'user login', properties: {} }],
  ],
};

/**
 * Page properties via mapping.settings.set with setType: 'page'.
 * silent: true suppresses trackEvent, since FullStory captures the page
 * itself.
 */
export const setPageProperties: Flow.StepExample<Partial<Settings>> = {
  title: 'Set page properties',
  description:
    'A checkout start names the FullStory page Checkout and sets the cart value as a page property, without a track. A pageName overrides the Pages defined by URL, and FullStory keeps at most 7,500 unique page names, so each rule names one fixed page, never a title.',
  in: getEvent('checkout start', { timestamp: 1700000106000 }),
  mapping: {
    silent: true,
    settings: {
      set: {
        map: {
          pageName: { value: 'Checkout' },
          cart_value: 'data.value',
        },
      },
      setType: 'page',
    },
  },
  out: [
    [
      'fullstory.setProperties',
      { type: 'page', properties: { pageName: 'Checkout', cart_value: 462 } },
    ],
  ],
};

/**
 * Combined features -- identify the user, set user properties, then fire
 * the event. Tests push execution order: identify -> setProperties -> trackEvent.
 */
export const combinedFeatures: Flow.StepExample<Partial<Settings>> = {
  title: 'Combined features',
  description:
    'An order fires FullStory setIdentity, a lasting user property and the Order Completed event in the canonical execution order.',
  in: getEvent('order complete', { timestamp: 1700000107000 }),
  mapping: {
    name: 'Order Completed',
    data: orderCompletedData,
    settings: {
      identify: { map: { uid: 'user.id' } },
      set: { map: { has_ordered: { value: true } } },
    },
  },
  out: [
    ['fullstory.setIdentity', { uid: 'us3r' }],
    [
      'fullstory.setProperties',
      { type: 'user', properties: { has_ordered: true } },
    ],
    [
      'fullstory.trackEvent',
      { name: 'Order Completed', properties: orderCompletedProperties },
    ],
  ],
};

/**
 * silent: true with identify -- mapping.silent suppresses trackEvent but
 * still executes identify and set from the mapping rule.
 */
export const silentWithIdentify: Flow.StepExample<Partial<Settings>> = {
  public: false,
  description: 'A silent rule still runs its identify.',
  in: createEvent({
    name: 'user login',
    timestamp: 1700000108000,
    user: { id: 'u-123', name: 'Jane Doe' },
  }),
  mapping: {
    silent: true,
    settings: {
      identify: {
        map: {
          uid: 'user.id',
          properties: {
            map: {
              displayName: 'user.name',
            },
          },
        },
      },
    },
  },
  out: [
    [
      'fullstory.setIdentity',
      { uid: 'u-123', properties: { displayName: 'Jane Doe' } },
    ],
  ],
};

/**
 * User logout -- reset: true releases the browser from the identified user,
 * so the next person on it is not recorded under the previous one's card.
 * silent: true because only the release runs, no trackEvent.
 */
export const userLogoutReset: Flow.StepExample<Partial<Settings>> = {
  title: 'User logout reset',
  description:
    'A user logout calls FullStory setIdentity with anonymous: true, so the sessions after it no longer belong to the user who logged out.',
  in: createEvent({ name: 'user logout', timestamp: 1700000109000 }),
  mapping: {
    silent: true,
    settings: {
      reset: true,
    },
  },
  out: [['fullstory.setIdentity', { anonymous: true }]],
};

/**
 * Consent grant -- settings.consent maps walkerOS consent key "analytics"
 * to FullStory "capture" action. Granting consent calls FullStory('start').
 *
 * Uses command='consent' so the test runner dispatches via
 * elb('walker consent', in) instead of pushing an event.
 */
export const consentGrantCapture: Flow.StepExample<
  Partial<Settings>,
  Partial<Config>
> = {
  title: 'Start capture',
  description:
    "With settings.consent mapping analytics to 'capture', a walker consent grant for analytics calls FullStory start to begin session recording.",
  command: 'consent',
  in: { analytics: true } as WalkerOS.Consent,
  settings: {
    consent: {
      analytics: 'capture',
    },
  },
  config: { consent: { analytics: true } },
  out: [['fullstory.start']],
};

/**
 * Consent revoke -- after analytics consent is granted (FullStory starts
 * capture), revoking it calls FullStory('shutdown'). The destination is never
 * loaded under denied consent, so the shutdown is a real revocation of an
 * already-granted destination.
 */
export const consentRevokeCapture: Flow.StepExample<
  Partial<Settings>,
  Partial<Config>
> = {
  title: 'Shutdown capture',
  description:
    "With settings.consent mapping analytics to 'capture', a walker consent revoke for analytics calls FullStory shutdown to stop session recording.",
  command: 'consent',
  in: { analytics: false } as WalkerOS.Consent,
  settings: {
    consent: {
      analytics: 'capture',
    },
  },
  config: { consent: { analytics: true } },
  out: [['fullstory.shutdown']],
};

/**
 * Consent flag -- settings.consent maps walkerOS consent key to FullStory
 * "consent" action. The required consent starts capture, the table sets the
 * flag on top: granting calls start and setIdentity({ consent: true }).
 */
export const consentGrantFlag: Flow.StepExample<
  Partial<Settings>,
  Partial<Config>
> = {
  title: 'Consent flag granted',
  description:
    "With config.consent requiring marketing and settings.consent mapping it to 'consent', a walker consent grant for marketing starts FullStory capture and sets the identity consent flag to true.",
  command: 'consent',
  in: { marketing: true } as WalkerOS.Consent,
  settings: {
    consent: {
      marketing: 'consent',
    },
  },
  config: { consent: { marketing: true } },
  out: [['fullstory.start'], ['fullstory.setIdentity', { consent: true }]],
};

/**
 * Consent flag revoke -- after marketing consent is granted (the destination
 * loads), revoking it stops capture, as the required consent always does,
 * and calls setIdentity({ consent: false }). The destination is never loaded
 * under denied consent, so the revoke acts on an already-granted destination.
 */
export const consentRevokeFlag: Flow.StepExample<
  Partial<Settings>,
  Partial<Config>
> = {
  title: 'Consent flag revoked',
  description:
    "With config.consent requiring marketing and settings.consent mapping it to 'consent', a walker consent revoke for marketing stops FullStory capture and sets the identity consent flag to false.",
  command: 'consent',
  in: { marketing: false } as WalkerOS.Consent,
  settings: {
    consent: {
      marketing: 'consent',
    },
  },
  config: { consent: { marketing: true } },
  out: [['fullstory.shutdown'], ['fullstory.setIdentity', { consent: false }]],
};

/** A silent rule without settings of its own calls nothing. */
export const silentRule: Flow.StepExample<Partial<Settings>> = {
  public: false,
  description: 'A rule with silent: true and no settings calls nothing.',
  in: getEvent('page view', { timestamp: 1700000120000 }),
  mapping: { silent: true },
  out: [],
};

/** The FullStory SDK throws while it starts, so the push reports it. */
export const fullstoryUnreachable: Flow.StepExample<Partial<Settings>> = {
  public: false,
  description:
    'The FullStory SDK throws while it starts, so the destination does not start and the push can be retried.',
  in: getEvent('product view', { timestamp: 1700000121000 }),
  respond: { error: 'network' },
  out: [],
  outcome: { status: 'failed', code: 'vendor-not-ready', retryable: true },
};

/**
 * A silent page rule mapping only cart_value on a checkout start without
 * data: no property resolves and the rule suppresses the event, so nothing
 * is sent. A declared skip: an unmet mapping, not a failure.
 */
export const setPagePropertiesWithoutData: Flow.StepExample<Partial<Settings>> =
  {
    public: false,
    description:
      'A silent rule whose property mapping finds no data sends nothing: an unmet mapping, not a failure, so the push returns normally.',
    in: { name: 'checkout start', entity: 'checkout', action: 'start' },
    mapping: {
      silent: true,
      settings: { set: { map: { cart_value: 'data.value' } }, setType: 'page' },
    },
    out: [],
  };

/**
 * The silent identify rule of silentWithIdentify on a login without data: no
 * uid resolves and the rule suppresses the event, so nothing is sent. A
 * declared skip.
 */
export const silentIdentifyWithoutData: Flow.StepExample<Partial<Settings>> = {
  public: false,
  description:
    'A silent rule whose identify mapping finds no uid sends nothing: an unmet mapping, not a failure, so the push returns normally.',
  in: { name: 'user login', entity: 'user', action: 'login' },
  mapping: silentWithIdentify.mapping,
  out: [],
};
