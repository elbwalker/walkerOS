import type { Flow } from '@walkeros/core';
import { createEvent, getEvent } from '@walkeros/core';
import type { Settings } from '../types';

/**
 * RudderStack server destination invokes the injected `env.analytics` SDK
 * methods (`track`, `identify`, `group`, `page`, `screen`, `alias`) - not a
 * raw HTTP endpoint. Each `out` entry is therefore
 * `[callable, params]` where `callable` is the dotted method name
 * (e.g. `'analytics.track'`) and `params` is the object passed to the SDK.
 *
 * Examples may emit multiple calls in order (e.g. identify + track), so
 * every `out` is wrapped as `[[callable, params], ...]`.
 */

/**
 * Default event forwarding -- analytics.track() with event name and empty
 * properties. userId resolved from default settings.userId = 'user.id'.
 */
export const defaultTrack: Flow.StepExample<Partial<Settings>> = {
  title: 'Default track',
  description:
    'A walker event becomes a RudderStack analytics.track call with userId and anonymousId resolved from the event.',
  in: getEvent('product view', {
    id: 'ev1700000100',
    timestamp: 1700000100000,
    user: { id: 'us3r', session: 's3ss10n' },
  }),
  out: [
    [
      'analytics.track',
      {
        messageId: 'ev1700000100',
        userId: 'us3r',
        anonymousId: 's3ss10n',
        event: 'product view',
        properties: {},
        timestamp: new Date(1700000100000),
      },
    ],
  ],
};

/**
 * Mapped event name -- mapping.name renames the event for RudderStack.
 */
export const mappedEventName: Flow.StepExample<Partial<Settings>> = {
  title: 'Renamed event',
  description:
    'A mapping renames the event so the RudderStack track call uses a canonical name such as Order Completed.',
  in: getEvent('order complete', {
    id: 'ev1700000101',
    timestamp: 1700000101000,
    user: { id: 'us3r', session: 's3ss10n' },
  }),
  mapping: {
    name: 'Order Completed',
  },
  out: [
    [
      'analytics.track',
      {
        messageId: 'ev1700000101',
        userId: 'us3r',
        anonymousId: 's3ss10n',
        event: 'Order Completed',
        properties: {},
        timestamp: new Date(1700000101000),
      },
    ],
  ],
};

/**
 * Destination-level identify -- fires analytics.identify() on first push
 * when settings.identify mapping resolves. Then fires analytics.track().
 */
export const destinationIdentify: Flow.StepExample<Partial<Settings>> = {
  title: 'Destination identify',
  description:
    "With settings.identify mapping the plan trait to 'user.plan', the first push fires analytics.identify with the traits before the track call. Later pushes repeat it only when the visitor (userId or anonymousId) or the traits differ.",
  in: getEvent('page view', {
    id: 'ev1700000102',
    timestamp: 1700000102000,
    user: { id: 'us3r', session: 's3ss10n', plan: 'premium' },
  }),
  settings: {
    identify: {
      map: {
        traits: {
          map: {
            plan: 'user.plan',
          },
        },
      },
    },
  },
  out: [
    [
      'analytics.identify',
      {
        messageId: 'ev1700000102-identify',
        userId: 'us3r',
        anonymousId: 's3ss10n',
        traits: { plan: 'premium' },
        timestamp: new Date(1700000102000),
      },
    ],
    [
      'analytics.track',
      {
        messageId: 'ev1700000102',
        userId: 'us3r',
        anonymousId: 's3ss10n',
        event: 'page view',
        properties: {},
        timestamp: new Date(1700000102000),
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
    'A user login fires only an analytics.identify call with the resolved userId and traits, skipping the track.',
  in: createEvent({
    name: 'user login',
    id: 'ev1700000103',
    timestamp: 1700000103000,
    user: {
      id: 'new-user-123',
      session: 's3ss10n',
      name: 'Jane Doe',
    },
    data: { plan: 'premium' },
  }),
  mapping: {
    silent: true,
    settings: {
      identify: {
        map: {
          userId: 'user.id',
          traits: {
            map: {
              name: 'user.name',
              plan: 'data.plan',
            },
          },
        },
      },
    },
  },
  out: [
    [
      'analytics.identify',
      {
        messageId: 'ev1700000103-identify',
        userId: 'new-user-123',
        anonymousId: 's3ss10n',
        traits: { name: 'Jane Doe', plan: 'premium' },
        timestamp: new Date(1700000103000),
      },
    ],
  ],
};

/**
 * Per-event group with silent -- company update fires group() only.
 */
export const companyGroup: Flow.StepExample<Partial<Settings>> = {
  title: 'Group company',
  description:
    'A company update fires analytics.group with the groupId and group traits for B2B account tracking.',
  in: createEvent({
    name: 'company update',
    id: 'ev1700000104',
    timestamp: 1700000104000,
    user: { id: 'us3r', session: 's3ss10n' },
    data: {
      company_id: 'comp-456',
      company_name: 'Acme',
      industry: 'tech',
      employees: 50,
    },
  }),
  mapping: {
    silent: true,
    settings: {
      group: {
        map: {
          groupId: 'data.company_id',
          traits: {
            map: {
              name: 'data.company_name',
              industry: 'data.industry',
              employees: 'data.employees',
            },
          },
        },
      },
    },
  },
  out: [
    [
      'analytics.group',
      {
        messageId: 'ev1700000104-group',
        userId: 'us3r',
        anonymousId: 's3ss10n',
        groupId: 'comp-456',
        traits: { name: 'Acme', industry: 'tech', employees: 50 },
        timestamp: new Date(1700000104000),
      },
    ],
  ],
};

/**
 * Explicit page() call with properties. RudderStack requires name -- resolved
 * from mapping. silent: true suppresses track().
 */
export const pageView: Flow.StepExample<Partial<Settings>> = {
  title: 'Page view',
  description:
    'A page view fires analytics.page with a resolved page name and properties instead of a generic track.',
  in: getEvent('page view', {
    id: 'ev1700000105',
    timestamp: 1700000105000,
    user: { id: 'us3r', session: 's3ss10n' },
    data: {
      id: '/docs/getting-started/',
      title: 'Getting Started',
      section: 'tutorials',
    },
  }),
  mapping: {
    silent: true,
    settings: {
      page: {
        map: {
          name: 'data.title',
          properties: {
            map: {
              section: 'data.section',
            },
          },
        },
      },
    },
  },
  out: [
    [
      'analytics.page',
      {
        messageId: 'ev1700000105-page',
        userId: 'us3r',
        anonymousId: 's3ss10n',
        name: 'Getting Started',
        properties: { section: 'tutorials' },
        timestamp: new Date(1700000105000),
      },
    ],
  ],
};

/**
 * Screen call -- server-only method for mobile app backends.
 * RudderStack requires name -- resolved from mapping.
 */
export const screenView: Flow.StepExample<Partial<Settings>> = {
  title: 'Screen view',
  description:
    'A screen view from a mobile app backend fires analytics.screen with a screen name and properties.',
  in: createEvent({
    name: 'screen view',
    id: 'ev1700000106',
    timestamp: 1700000106000,
    user: { id: 'us3r', session: 's3ss10n' },
    data: {
      name: 'Welcome',
      section: 'onboarding',
      build: '1.2.3',
    },
  }),
  mapping: {
    silent: true,
    settings: {
      screen: {
        map: {
          name: 'data.name',
          properties: {
            map: {
              build: 'data.build',
            },
          },
        },
      },
    },
  },
  out: [
    [
      'analytics.screen',
      {
        messageId: 'ev1700000106-screen',
        userId: 'us3r',
        anonymousId: 's3ss10n',
        name: 'Welcome',
        properties: { build: '1.2.3' },
        timestamp: new Date(1700000106000),
      },
    ],
  ],
};

/**
 * Alias call -- links anonymous user identity to registered user.
 * silent: true suppresses track(). Requires previousId from mapping.
 */
export const aliasUser: Flow.StepExample<Partial<Settings>> = {
  title: 'Alias user',
  description:
    'An identity merge fires analytics.alias to link a previous anonymous id to the newly registered user id.',
  in: createEvent({
    name: 'identity merge',
    id: 'ev1700000107',
    timestamp: 1700000107000,
    user: { id: 'registered-456', session: 's3ss10n' },
    data: {
      anonymous_id: 'anonymous-123',
    },
  }),
  mapping: {
    silent: true,
    settings: {
      alias: {
        map: {
          previousId: 'data.anonymous_id',
        },
      },
    },
  },
  out: [
    [
      'analytics.alias',
      {
        messageId: 'ev1700000107-alias',
        userId: 'registered-456',
        previousId: 'anonymous-123',
        timestamp: new Date(1700000107000),
      },
    ],
  ],
};

/**
 * AnonymousId only -- no userId resolved. RudderStack accepts anonymousId alone.
 */
export const anonymousOnly: Flow.StepExample<Partial<Settings>> = {
  title: 'Anonymous only',
  description:
    'When no userId is resolved RudderStack accepts the track call keyed solely by anonymousId.',
  in: getEvent('product view', {
    id: 'ev1700000108',
    timestamp: 1700000108000,
    user: { session: 's3ss10n' },
  }),
  settings: {
    userId: undefined,
  },
  out: [
    [
      'analytics.track',
      {
        messageId: 'ev1700000108',
        anonymousId: 's3ss10n',
        event: 'product view',
        properties: {},
        timestamp: new Date(1700000108000),
      },
    ],
  ],
};

/**
 * AnonymousId from the device -- the default anonymousId reads user.device
 * first, then user.session.
 */
export const anonymousFromDevice: Flow.StepExample<Partial<Settings>> = {
  title: 'Anonymous from device',
  description:
    'The anonymousId defaults to user.device, then user.session, so an anonymous visitor keeps one anonymousId across sessions.',
  in: getEvent('product view', {
    id: 'ev1700000123',
    timestamp: 1700000123000,
    user: { device: 'd3v1c3', session: 's3ss10n' },
  }),
  out: [
    [
      'analytics.track',
      {
        messageId: 'ev1700000123',
        anonymousId: 'd3v1c3',
        event: 'product view',
        properties: {},
        timestamp: new Date(1700000123000),
      },
    ],
  ],
};

/**
 * Integrations routing -- settings.integrations goes on every call, so
 * RudderStack forwards the event only to the destinations it names.
 */
export const integrationsRouting: Flow.StepExample<Partial<Settings>> = {
  title: 'Integrations routing',
  description:
    'settings.integrations is sent on every call: with All false and Mixpanel true, RudderStack forwards the event to Mixpanel only.',
  in: getEvent('product view', {
    id: 'ev1700000124',
    timestamp: 1700000124000,
    user: { id: 'us3r', session: 's3ss10n' },
  }),
  settings: {
    integrations: { All: false, Mixpanel: true },
  },
  out: [
    [
      'analytics.track',
      {
        messageId: 'ev1700000124',
        userId: 'us3r',
        anonymousId: 's3ss10n',
        event: 'product view',
        properties: {},
        timestamp: new Date(1700000124000),
        integrations: { All: false, Mixpanel: true },
      },
    ],
  ],
};

/**
 * Mapped context -- settings.context resolves against { ingest, event }, so
 * the visitor's IP reaches RudderStack as context.ip, the field it reads for
 * geolocation. Nothing is filled unless mapped.
 */
export const mappedContext: Flow.StepExample<Partial<Settings>> = {
  title: 'Mapped context',
  description:
    "settings.context maps the call's context from { ingest, event }: the IP from ingest.ip, else event.user.ip, is sent as context.ip, which RudderStack reads for geolocation.",
  in: getEvent('product view', {
    id: 'ev1700000126',
    timestamp: 1700000126000,
    user: { id: 'us3r', session: 's3ss10n', ip: '192.0.2.1' },
  }),
  settings: {
    context: { map: { ip: ['ingest.ip', 'event.user.ip'] } },
  },
  out: [
    [
      'analytics.track',
      {
        messageId: 'ev1700000126',
        userId: 'us3r',
        anonymousId: 's3ss10n',
        event: 'product view',
        properties: {},
        timestamp: new Date(1700000126000),
        context: { ip: '192.0.2.1' },
      },
    ],
  ],
};

/**
 * Alias without a userId -- RudderStack's alias links the previous id to a
 * userId, so an event without one cannot be aliased.
 */
export const aliasWithoutUserId: Flow.StepExample<Partial<Settings>> = {
  public: false,
  title: 'Alias without userId',
  description:
    'An alias rule on an event without a userId cannot be sent to RudderStack, which links the previous id to a userId: the push fails with missing-input and is not retried.',
  in: createEvent({
    name: 'identity merge',
    id: 'ev1700000127',
    timestamp: 1700000127000,
    user: { session: 's3ss10n' },
    data: { anonymous_id: 'anonymous-123' },
  }),
  mapping: aliasUser.mapping,
  out: [],
  outcome: { status: 'failed', code: 'missing-input', retryable: false },
};

/**
 * No identity -- neither userId nor anonymousId resolves from the event, so
 * RudderStack cannot take it: the push fails with missing-input instead of
 * counting as delivered. One per event name above, so every example's event
 * without identity has its declared outcome.
 */
function withoutIdentity(
  name: string,
  timestamp: number,
): Flow.StepExample<Partial<Settings>> {
  const [entity, action] = name.split(' ');
  return {
    public: false,
    description: `A ${name} event without userId or anonymousId cannot be sent to RudderStack: the push fails with missing-input instead of counting as delivered.`,
    in: { name, entity, action, timestamp },
    out: [],
    outcome: { status: 'failed', code: 'missing-input', retryable: false },
  };
}

export const noIdentityProduct = withoutIdentity('product view', 1700000110000);
export const noIdentityOrder = withoutIdentity('order complete', 1700000111000);
export const noIdentityPage = withoutIdentity('page view', 1700000112000);
export const noIdentityLogin = withoutIdentity('user login', 1700000113000);
export const noIdentityCompany = withoutIdentity(
  'company update',
  1700000114000,
);
export const noIdentityScreen = withoutIdentity('screen view', 1700000115000);
export const noIdentityMerge = withoutIdentity('identity merge', 1700000116000);

/** A silent rule without identify, group, page, screen or alias calls nothing. */
export const silentRule: Flow.StepExample<Partial<Settings>> = {
  public: false,
  description:
    'A rule with silent: true and no identify, group, page, screen or alias mapping sends nothing to RudderStack.',
  in: getEvent('page view', {
    timestamp: 1700000117000,
    user: { id: 'us3r', session: 's3ss10n' },
  }),
  mapping: { silent: true },
  out: [],
};

/**
 * Wildcard ignore -- the event matches a mapping rule with ignore: true.
 * The destination fires zero SDK calls.
 */
export const wildcardIgnored: Flow.StepExample<Partial<Settings>> = {
  public: false,
  in: createEvent({
    name: 'debug noise',
    timestamp: 1700000109000,
    user: { id: 'us3r', session: 's3ss10n' },
  }),
  mapping: { ignore: true },
  out: [],
};

/**
 * The silent group rule of companyGroup on an event without company data: no
 * groupId resolves and the rule suppresses the track, so nothing is sent.
 */
export const companyGroupWithoutData: Flow.StepExample<Partial<Settings>> = {
  public: false,
  description:
    'A silent group rule whose groupId finds no data sends nothing: an unmet mapping, not a failure, so the push returns normally.',
  in: {
    name: 'company update',
    entity: 'company',
    action: 'update',
    timestamp: 1700000120000,
    user: { id: 'us3r', session: 's3ss10n' },
  },
  mapping: companyGroup.mapping,
  out: [],
};
