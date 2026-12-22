import type { Flow } from '@walkeros/core';
import { createEvent, getEvent } from '@walkeros/core';
import type { Settings } from '../types';

/**
 * Default event forwarding -- trackClient.track() with event name and data.
 * customerId resolved from default settings.customerId = 'user.id'. The
 * identify before it links the visitor's anonymous events to the person.
 */
export const defaultTrack: Flow.StepExample<Partial<Settings>> = {
  title: 'Default track',
  description:
    'A walkerOS event is forwarded to Customer.io as a track call keyed by the user id. An identify first links the anonymous id to the person, once per pair, so events from before the login join the profile.',
  in: getEvent('product view', {
    id: 'c1a2b3c4d5e60100',
    timestamp: 1700000100000,
    user: { id: 'us3r', session: 's3ss10n' },
  }),
  out: [
    ['trackClient.identify', 'us3r', { anonymous_id: 's3ss10n' }],
    [
      'trackClient.track',
      'us3r',
      {
        name: 'product view',
        data: {},
        timestamp: 1700000100,
        id: '01HF7YDVN02KDQ188GJ2KJ9N7K',
      },
    ],
  ],
};

/**
 * Mapped event name -- mapping.name renames the event for Customer.io.
 */
export const mappedEventName: Flow.StepExample<Partial<Settings>> = {
  title: 'Rename event',
  description:
    'A mapping rule renames the walker event to a Customer.io-specific event name such as purchase.',
  in: getEvent('order complete', {
    id: 'c1a2b3c4d5e60101',
    timestamp: 1700000101000,
    user: { id: 'us3r', session: 's3ss10n' },
  }),
  mapping: {
    name: 'purchase',
  },
  out: [
    ['trackClient.identify', 'us3r', { anonymous_id: 's3ss10n' }],
    [
      'trackClient.track',
      'us3r',
      {
        name: 'purchase',
        data: {},
        timestamp: 1700000101,
        id: '01HF7YDWM89ZTYTYEVKJ02AR3R',
      },
    ],
  ],
};

/**
 * Track with mapped data properties.
 */
export const mappedData: Flow.StepExample<Partial<Settings>> = {
  title: 'Mapped properties',
  description:
    'A data mapping transforms the event payload into Customer.io track properties for an order.',
  in: getEvent('order complete', {
    id: 'c1a2b3c4d5e60102',
    timestamp: 1700000102000,
    user: { id: 'us3r', session: 's3ss10n' },
    data: { id: '0rd3r1d', value: 555, currency: 'EUR' },
  }),
  mapping: {
    name: 'purchase',
    data: {
      map: {
        order_id: 'data.id',
        value: 'data.value',
        currency: 'data.currency',
      },
    },
  },
  out: [
    ['trackClient.identify', 'us3r', { anonymous_id: 's3ss10n' }],
    [
      'trackClient.track',
      'us3r',
      {
        name: 'purchase',
        data: { order_id: '0rd3r1d', value: 555, currency: 'EUR' },
        timestamp: 1700000102,
        id: '01HF7YDXKG6AG1FKFZR26DKSZW',
      },
    ],
  ],
};

/**
 * Anonymous event -- no customerId resolved, falls back to trackAnonymous().
 */
export const anonymousTrack: Flow.StepExample<Partial<Settings>> = {
  title: 'Anonymous track',
  description:
    'When no customer id is resolved the event is sent via trackAnonymous keyed by the device id, or the session id without one.',
  in: getEvent('product view', {
    id: 'c1a2b3c4d5e60103',
    timestamp: 1700000103000,
    user: { session: 's3ss10n', device: 'c00k13' },
  }),
  out: [
    [
      'trackClient.trackAnonymous',
      'c00k13',
      {
        name: 'product view',
        data: {},
        timestamp: 1700000103,
        id: '01HF7YDYJRXXHTZ9CF84YP0Q2X',
      },
    ],
  ],
};

/**
 * Destination-level identify -- fires trackClient.identify() on first push
 * when settings.identify mapping resolves. Then fires trackClient.track().
 */
export const destinationIdentify: Flow.StepExample<Partial<Settings>> = {
  title: 'Destination identify',
  description:
    'With settings.identify mapping user.email, the destination fires a Customer.io identify call before the track, on the first push and again when the customer or the attributes change.',
  in: getEvent('page view', {
    id: 'c1a2b3c4d5e60104',
    timestamp: 1700000104000,
    user: { id: 'us3r', session: 's3ss10n', email: 'user@example.com' },
  }),
  settings: {
    identify: {
      map: {
        email: 'user.email',
      },
    },
  },
  out: [
    [
      'trackClient.identify',
      'us3r',
      { anonymous_id: 's3ss10n', email: 'user@example.com' },
    ],
    [
      'trackClient.track',
      'us3r',
      {
        name: 'page view',
        data: {},
        timestamp: 1700000104,
        id: '01HF7YDZJ00YRGHARMRXHPRJP0',
      },
    ],
  ],
};

/**
 * Per-event identify with silent -- user login fires identify() only.
 */
export const userLoginIdentify: Flow.StepExample<Partial<Settings>> = {
  title: 'User login identify',
  description:
    'A user login triggers only a Customer.io identify call with profile attributes, skipping the track.',
  in: createEvent({
    name: 'user login',
    timestamp: 1700000105000,
    user: {
      id: 'us3r',
      session: 's3ss10n',
      email: 'user@acme.com',
      firstName: 'Jane',
    },
    data: { plan: 'premium' },
  }),
  mapping: {
    silent: true,
    settings: {
      identify: {
        map: {
          email: 'user.email',
          first_name: 'user.firstName',
          plan: 'data.plan',
        },
      },
    },
  },
  out: [
    [
      'trackClient.identify',
      'us3r',
      {
        anonymous_id: 's3ss10n',
        email: 'user@acme.com',
        first_name: 'Jane',
        plan: 'premium',
      },
    ],
  ],
};

/**
 * Page view -- settings.page tracks a page event named by the url.
 * silent: true suppresses the walkerOS event's own track().
 */
export const pageView: Flow.StepExample<Partial<Settings>> = {
  title: 'Page view',
  description:
    'A page view becomes a Customer.io page event instead of a generic track call: the URL is its name, every other mapped field its data.',
  in: getEvent('page view', {
    id: 'c1a2b3c4d5e60106',
    timestamp: 1700000106000,
    user: { id: 'us3r', session: 's3ss10n' },
    data: { id: '/pricing', referrer: 'https://google.com' },
    source: {
      type: 'express',
      platform: 'server',
      url: 'https://example.com/pricing',
    },
  }),
  mapping: {
    silent: true,
    settings: {
      page: {
        map: {
          url: 'source.url',
          referrer: 'data.referrer',
        },
      },
    },
  },
  out: [
    ['trackClient.identify', 'us3r', { anonymous_id: 's3ss10n' }],
    [
      'trackClient.track',
      'us3r',
      {
        type: 'page',
        name: 'https://example.com/pricing',
        data: { referrer: 'https://google.com' },
        timestamp: 1700000106,
        id: '01HF7YE1GGDSYM46A2XAGXQTPY',
      },
    ],
  ],
};

/**
 * Destroy -- permanently deletes a person from Customer.io.
 */
export const destroyPerson: Flow.StepExample<Partial<Settings>> = {
  title: 'Destroy person',
  description:
    'A user delete event permanently removes the person from Customer.io via trackClient.destroy.',
  in: createEvent({
    name: 'user delete',
    timestamp: 1700000107000,
    user: { id: 'us3r', session: 's3ss10n' },
  }),
  mapping: {
    silent: true,
    settings: {
      destroy: true,
    },
  },
  out: [['trackClient.destroy', 'us3r']],
};

/**
 * Suppress -- unlike destroy, the id cannot be re-added.
 */
export const suppressPerson: Flow.StepExample<Partial<Settings>> = {
  title: 'Suppress person',
  description:
    'A user suppress event suppresses the person via trackClient.suppress; unlike destroy, the id cannot be re-added.',
  in: createEvent({
    name: 'user suppress',
    timestamp: 1700000108000,
    user: { id: 'us3r', session: 's3ss10n' },
  }),
  mapping: {
    silent: true,
    settings: {
      suppress: true,
    },
  },
  out: [['trackClient.suppress', 'us3r']],
};

/**
 * Unsuppress -- resumes messaging for a suppressed person.
 */
export const unsuppressPerson: Flow.StepExample<Partial<Settings>> = {
  title: 'Unsuppress person',
  description:
    'A user unsuppress event lifts an earlier suppress for the person via trackClient.unsuppress.',
  in: createEvent({
    name: 'user unsuppress',
    timestamp: 1700000109000,
    user: { id: 'us3r', session: 's3ss10n' },
  }),
  mapping: {
    silent: true,
    settings: {
      unsuppress: true,
    },
  },
  out: [['trackClient.unsuppress', 'us3r']],
};

/**
 * A destroy or suppress rule that also tracks: the push fails before anything
 * is sent, since the track could create the person again.
 */
export const destroyWithTrack: Flow.StepExample<Partial<Settings>> = {
  public: false,
  description:
    'A destroy rule without silent: true fails with config: tracking the event after the deletion could create the person again.',
  in: createEvent({
    name: 'user delete',
    timestamp: 1700000107500,
    user: { id: 'us3r', session: 's3ss10n' },
  }),
  mapping: { settings: { destroy: true } },
  out: [],
  outcome: { status: 'failed', code: 'config', retryable: false },
};

export const suppressWithTrack: Flow.StepExample<Partial<Settings>> = {
  public: false,
  description:
    'A suppress rule without silent: true fails with config: tracking the event of a suppressed person sends what the rule was meant to stop.',
  in: createEvent({
    name: 'user suppress',
    timestamp: 1700000108500,
    user: { id: 'us3r', session: 's3ss10n' },
  }),
  mapping: { settings: { suppress: true } },
  out: [],
  outcome: { status: 'failed', code: 'config', retryable: false },
};

/**
 * Page and track in one push -- two events, so two ids: Customer.io drops an
 * event whose id it already received.
 */
export const pageViewAndTrack: Flow.StepExample<Partial<Settings>> = {
  public: false,
  description:
    'A page rule without silent: true sends the page event and the track, each with an id of its own.',
  in: getEvent('page view', {
    id: 'c1a2b3c4d5e60106',
    timestamp: 1700000106000,
    user: { id: 'us3r' },
  }),
  mapping: {
    settings: { page: { map: { url: { value: 'https://example.com/' } } } },
  },
  out: [
    [
      'trackClient.track',
      'us3r',
      {
        type: 'page',
        name: 'https://example.com/',
        data: {},
        timestamp: 1700000106,
        id: '01HF7YE1GGDZAZ489WBD05T2S7',
      },
    ],
    [
      'trackClient.track',
      'us3r',
      {
        name: 'page view',
        data: {},
        timestamp: 1700000106,
        id: '01HF7YE1GGDSYM46A2XAGXQTPY',
      },
    ],
  ],
};

/**
 * Wildcard ignore -- the event matches a mapping rule with ignore: true.
 * The destination fires zero SDK calls.
 */
export const wildcardIgnored: Flow.StepExample<Partial<Settings>> = {
  public: false,
  in: createEvent({
    name: 'debug noise',
    timestamp: 1700000110000,
    user: { id: 'us3r', session: 's3ss10n' },
  }),
  mapping: { ignore: true },
  out: [],
};

/** A silent rule sends nothing to Customer.io. */
export const silentRule: Flow.StepExample = {
  public: false,
  description: 'A rule with silent: true sends nothing to Customer.io.',
  in: getEvent('page view', { timestamp: 1700000990000 }),
  mapping: { silent: true },
  out: [],
};

/**
 * No identity -- Customer.io needs a customerId or anonymousId for the event, so the
 * push fails with missing-input instead of counting as delivered. One per
 * event name above, so every example's event without identity has its
 * declared outcome.
 */
function withoutIdentity(name: string, timestamp: number): Flow.StepExample {
  const [entity, action] = name.split(' ');
  return {
    public: false,
    description: `A ${name} event without a customerId or anonymousId cannot be sent to Customer.io: the push fails with missing-input instead of counting as delivered.`,
    in: { name, entity, action, timestamp },
    out: [],
    outcome: { status: 'failed', code: 'missing-input', retryable: false },
  };
}

export const noIdentityProductView = withoutIdentity(
  'product view',
  1700000991000,
);
export const noIdentityOrderComplete = withoutIdentity(
  'order complete',
  1700000991001,
);
export const noIdentityPageView = withoutIdentity('page view', 1700000991002);
export const noIdentityUserLogin = withoutIdentity('user login', 1700000991003);
export const noIdentityUserDelete = withoutIdentity(
  'user delete',
  1700000991004,
);
export const noIdentityUserSuppress = withoutIdentity(
  'user suppress',
  1700000991005,
);
export const noIdentityUserUnsuppress = withoutIdentity(
  'user unsuppress',
  1700000991006,
);
