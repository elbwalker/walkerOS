import type { Flow } from '@walkeros/core';
import { createEvent, getEvent } from '@walkeros/core';
import type { Settings } from '../types';

/**
 * Default event forwarding -- every walkerOS event becomes
 * userContext.trackEvent(event.name). No mapping, no eventTags.
 */
export const defaultEventForwarding: Flow.StepExample<Partial<Settings>> = {
  title: 'Default event',
  description:
    'A walker event becomes an Optimizely trackEvent call with the event name and empty eventTags.',
  in: getEvent('page view', { timestamp: 1700000100000 }),
  out: [
    ['optimizely.createInstance.createUserContext', 'us3r', {}],
    ['optimizely.createInstance.createUserContext.trackEvent', 'page view', {}],
  ],
};

/**
 * Mapped event name -- mapping.name renames the event key for Optimizely.
 * The eventKey must match an event created in the Optimizely project.
 */
export const mappedEventName: Flow.StepExample<Partial<Settings>> = {
  title: 'Mapped event key',
  description:
    'A mapping renames the walker event to an Optimizely event key defined in the project.',
  in: getEvent('product view', { timestamp: 1700000101000 }),
  mapping: {
    name: 'product_viewed',
  },
  out: [
    ['optimizely.createInstance.createUserContext', 'us3r', {}],
    [
      'optimizely.createInstance.createUserContext.trackEvent',
      'product_viewed',
      {},
    ],
  ],
};

/**
 * Event key setting -- mapping.settings.eventKey wins over the rule's name.
 */
export const eventKeySetting: Flow.StepExample<Partial<Settings>> = {
  title: 'Event key setting',
  description:
    "A rule's eventKey setting names the Optimizely event key and wins over the rule's name.",
  in: getEvent('product view', { timestamp: 1700000107000 }),
  mapping: {
    name: 'product_viewed',
    settings: { eventKey: 'product_view' },
  },
  out: [
    ['optimizely.createInstance.createUserContext', 'us3r', {}],
    [
      'optimizely.createInstance.createUserContext.trackEvent',
      'product_view',
      {},
    ],
  ],
};

/**
 * Revenue tracking -- Optimizely takes revenue as an integer in cents, so a
 * fn turns the order total into cents. Passed as eventTags.revenue.
 */
export const orderCompleteRevenue: Flow.StepExample<Partial<Settings>> = {
  title: 'Purchase revenue',
  description:
    'An order fires an Optimizely purchase event with the order total in cents as revenue, the value and the currency.',
  in: getEvent('order complete', { timestamp: 1700000102000 }),
  mapping: {
    name: 'purchase',
    settings: {
      revenue: {
        fn: (event: unknown) =>
          typeof event === 'object' &&
          event !== null &&
          'data' in event &&
          typeof event.data === 'object' &&
          event.data !== null &&
          'total' in event.data &&
          typeof event.data.total === 'number'
            ? Math.round(event.data.total * 100)
            : undefined,
      },
      value: 'data.value',
      eventTags: { map: { currency: 'data.currency' } },
    },
  },
  out: [
    ['optimizely.createInstance.createUserContext', 'us3r', {}],
    [
      'optimizely.createInstance.createUserContext.trackEvent',
      'purchase',
      { currency: 'EUR', revenue: 46722, value: 462 },
    ],
  ],
};

/**
 * Per-event attributes -- mapping.settings.attributes resolves to
 * key-value pairs that are applied via setAttribute() before trackEvent().
 */
export const signupWithAttributes: Flow.StepExample<Partial<Settings>> = {
  title: 'Signup with attributes',
  description:
    'A user signup sets per-event Optimizely attributes via setAttribute before firing the trackEvent.',
  in: createEvent({
    name: 'user signup',
    timestamp: 1700000103000,
    data: {
      method: 'google',
      source: 'referral',
    },
  }),
  mapping: {
    name: 'signup',
    settings: {
      attributes: {
        map: {
          signup_method: 'data.method',
          referral_source: 'data.source',
        },
      },
    },
  },
  out: [
    ['optimizely.createInstance.createUserContext', 'us3r', {}],
    [
      'optimizely.createInstance.createUserContext.setAttribute',
      'signup_method',
      'google',
    ],
    [
      'optimizely.createInstance.createUserContext.setAttribute',
      'referral_source',
      'referral',
    ],
    ['optimizely.createInstance.createUserContext.trackEvent', 'signup', {}],
  ],
};

/**
 * Wildcard ignore -- walkerOS's standard way to drop events. The rule
 * matches but does nothing. The destination fires zero SDK calls.
 */
export const wildcardIgnored: Flow.StepExample<Partial<Settings>> = {
  public: false,
  in: createEvent({ name: 'debug noise', timestamp: 1700000104000 }),
  mapping: { ignore: true },
  out: [],
};

/**
 * Skip track with attributes only -- fires setAttribute calls but no
 * trackEvent. Useful for enriching user context without a conversion.
 */
export const attributesOnlySilent: Flow.StepExample<Partial<Settings>> = {
  title: 'Attributes only',
  description:
    'A user identify sets Optimizely user attributes without firing a trackEvent for user enrichment.',
  in: createEvent({
    name: 'user identify',
    timestamp: 1700000105000,
    data: { plan: 'premium' },
    user: { id: 'us3r', country: 'DE' },
  }),
  mapping: {
    silent: true,
    settings: {
      attributes: {
        map: {
          plan: 'data.plan',
          country: 'user.country',
        },
      },
    },
  },
  out: [
    ['optimizely.createInstance.createUserContext', 'us3r', {}],
    [
      'optimizely.createInstance.createUserContext.setAttribute',
      'plan',
      'premium',
    ],
    [
      'optimizely.createInstance.createUserContext.setAttribute',
      'country',
      'DE',
    ],
  ],
};

/**
 * Consent revoked: no vendor call. walkerOS stops tracking, and the SDK's
 * dispatchers read the consent at each send, so nothing queued or stored
 * leaves either; the client keeps running.
 */
export const consentRevoked: Flow.StepExample<Partial<Settings>> = {
  title: 'Consent revoked',
  description:
    "For a destination with config.consent { analytics: true }, a walker consent command with analytics denied makes no Optimizely call: walkerOS stops tracking for the destination, the SDK's dispatchers send nothing while analytics is denied (queued and stored events included), and the client stays ready for the next grant.",
  command: 'consent',
  in: { analytics: false },
  out: [],
};

/**
 * Consent granted: no SDK call. The client kept running, so the next push
 * after a grant tracks again.
 */
export const consentGranted: Flow.StepExample<Partial<Settings>> = {
  public: false,
  description:
    'A walker consent grant makes no Optimizely call: the client kept running, so the next push tracks again.',
  command: 'consent',
  in: { analytics: true },
  out: [],
};

/** A silent rule sends no trackEvent. */
export const silentRule: Flow.StepExample<Partial<Settings>> = {
  public: false,
  description:
    'A rule with silent: true sends no trackEvent call; the user context the rule settings run on is still created.',
  in: getEvent('page view', { timestamp: 1700000106000 }),
  mapping: { silent: true },
  out: [['optimizely.createInstance.createUserContext', 'us3r', {}]],
};

/** Page view without a user: settings.userId resolves to nothing, nothing is sent. */
export const missingUserOnPageView: Flow.StepExample<Partial<Settings>> = {
  public: false,
  description:
    'Without a user id, settings.userId resolves to nothing: no user context can be created, so the push fails with missing-input instead of counting as delivered.',
  in: { name: 'page view', entity: 'page', action: 'view' },
  out: [],
  outcome: { status: 'failed', code: 'missing-input' },
};

/** Product view without a user: settings.userId resolves to nothing, nothing is sent. */
export const missingUserOnProductView: Flow.StepExample<Partial<Settings>> = {
  public: false,
  description:
    'Without a user id, settings.userId resolves to nothing: no user context can be created, so the push fails with missing-input instead of counting as delivered.',
  in: { name: 'product view', entity: 'product', action: 'view' },
  out: [],
  outcome: { status: 'failed', code: 'missing-input' },
};

/** Order complete without a user: settings.userId resolves to nothing, nothing is sent. */
export const missingUserOnOrderComplete: Flow.StepExample<Partial<Settings>> = {
  public: false,
  description:
    'Without a user id, settings.userId resolves to nothing: no user context can be created, so the push fails with missing-input instead of counting as delivered.',
  in: { name: 'order complete', entity: 'order', action: 'complete' },
  out: [],
  outcome: { status: 'failed', code: 'missing-input' },
};

/** User signup without a user: settings.userId resolves to nothing, nothing is sent. */
export const missingUserOnUserSignup: Flow.StepExample<Partial<Settings>> = {
  public: false,
  description:
    'Without a user id, settings.userId resolves to nothing: no user context can be created, so the push fails with missing-input instead of counting as delivered.',
  in: { name: 'user signup', entity: 'user', action: 'signup' },
  out: [],
  outcome: { status: 'failed', code: 'missing-input' },
};

/** Profile update without a user: settings.userId resolves to nothing, nothing is sent. */
export const missingUserOnIdentify: Flow.StepExample<Partial<Settings>> = {
  public: false,
  description:
    'Without a user id, settings.userId resolves to nothing: no user context can be created, so the push fails with missing-input instead of counting as delivered.',
  in: { name: 'user identify', entity: 'user', action: 'identify' },
  out: [],
  outcome: { status: 'failed', code: 'missing-input' },
};
