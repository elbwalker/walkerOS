import type { Flow } from '@walkeros/core';
import { createEvent, getEvent } from '@walkeros/core';
import type { Settings } from '../types';

/**
 * Segment server destination invokes the injected `env.analytics` SDK methods
 * (`track`, `identify`, `group`, `page`, `screen`) - not a raw HTTP endpoint.
 * Each `out` entry is therefore `[callable, params]` where `callable` is the
 * dotted method name (e.g. `'analytics.track'`) and `params` is the object
 * passed to the SDK.
 *
 * Examples may emit multiple calls in order (e.g. identify + track), so
 * every `out` is wrapped as `[[callable, params], ...]`.
 *
 * Each messageId ends in `04c0218b`, the digest of the write key
 * `test-write-key` the examples run with.
 */

/**
 * Default event forwarding -- analytics.track() with event name and empty
 * properties. userId resolved from default settings.userId = 'user.id'.
 */
export const defaultTrack: Flow.StepExample<Partial<Settings>> = {
  title: 'Default track',
  description:
    'A walker event becomes a Segment analytics.track call with userId and anonymousId resolved from the event.',
  in: getEvent('product view', {
    id: 'ev1700000100',
    timestamp: 1700000100000,
    user: { id: 'us3r', session: 's3ss10n' },
  }),
  out: [
    [
      'analytics.track',
      {
        messageId: 'ev1700000100-04c0218b',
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
 * Mapped event name -- mapping.name renames the event for Segment.
 */
export const mappedEventName: Flow.StepExample<Partial<Settings>> = {
  title: 'Renamed event',
  description:
    "A mapping renames the event so the Segment track call uses Segment's canonical 'Order Completed' name.",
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
        messageId: 'ev1700000101-04c0218b',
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
    "With settings.identify mapping the plan trait to 'user.plan', the first push fires Segment analytics.identify with the traits before the track call. Later pushes repeat it only when the visitor (userId or anonymousId) or the traits differ.",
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
        messageId: 'ev1700000102-identify-04c0218b',
        userId: 'us3r',
        anonymousId: 's3ss10n',
        traits: { plan: 'premium' },
        timestamp: new Date(1700000102000),
      },
    ],
    [
      'analytics.track',
      {
        messageId: 'ev1700000102-04c0218b',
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
    'A user login fires only Segment analytics.identify with the userId and traits, skipping the track.',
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
        messageId: 'ev1700000103-identify-04c0218b',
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
    'A company update fires Segment analytics.group with groupId and group traits for account-level tracking.',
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
        messageId: 'ev1700000104-group-04c0218b',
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
 * Explicit page() call with properties -- the canonical Segment page view.
 * silent: true suppresses track(); settings.page fires analytics.page().
 */
export const pageView: Flow.StepExample<Partial<Settings>> = {
  title: 'Page view',
  description:
    'A page view fires Segment analytics.page with category, name, and properties instead of a generic track.',
  in: getEvent('page view', {
    id: 'ev1700000105',
    timestamp: 1700000105000,
    user: { id: 'us3r', session: 's3ss10n' },
    data: {
      id: '/docs/getting-started/',
      category: 'docs',
      title: 'Getting Started',
      section: 'tutorials',
    },
  }),
  mapping: {
    silent: true,
    settings: {
      page: {
        map: {
          category: 'data.category',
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
        messageId: 'ev1700000105-page-04c0218b',
        userId: 'us3r',
        anonymousId: 's3ss10n',
        category: 'docs',
        name: 'Getting Started',
        properties: { section: 'tutorials' },
        timestamp: new Date(1700000105000),
      },
    ],
  ],
};

/**
 * Screen call -- server-only method for mobile app backends.
 */
export const screenView: Flow.StepExample<Partial<Settings>> = {
  title: 'Screen view',
  description:
    'A screen view fires Segment analytics.screen with name, category, and properties for mobile app tracking.',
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
          category: 'data.section',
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
        messageId: 'ev1700000106-screen-04c0218b',
        userId: 'us3r',
        anonymousId: 's3ss10n',
        name: 'Welcome',
        category: 'onboarding',
        properties: { build: '1.2.3' },
        timestamp: new Date(1700000106000),
      },
    ],
  ],
};

/**
 * AnonymousId only -- no userId resolved. Segment accepts anonymousId alone.
 */
export const anonymousOnly: Flow.StepExample<Partial<Settings>> = {
  title: 'Anonymous only',
  description:
    'When no userId is resolved Segment accepts a track call keyed solely by anonymousId.',
  in: getEvent('product view', {
    id: 'ev1700000107',
    timestamp: 1700000107000,
    user: { session: 's3ss10n' },
  }),
  settings: {
    userId: undefined,
  },
  out: [
    [
      'analytics.track',
      {
        messageId: 'ev1700000107-04c0218b',
        anonymousId: 's3ss10n',
        event: 'product view',
        properties: {},
        timestamp: new Date(1700000107000),
      },
    ],
  ],
};

/**
 * Consent context forwarding -- settings.consent maps walkerOS consent
 * keys to Segment categoryPreferences on the context object.
 */
export const consentForwarding: Flow.StepExample<Partial<Settings>> = {
  title: 'Consent forwarding',
  description:
    "With settings.consent mapping analytics to 'Analytics' and marketing to 'Advertising', the event's consent is sent as Segment categoryPreferences on the analytics context for downstream filtering.",
  in: getEvent('product view', {
    id: 'ev1700000108',
    timestamp: 1700000108000,
    user: { id: 'us3r', session: 's3ss10n' },
    consent: { analytics: true, marketing: true },
  }),
  settings: {
    consent: {
      analytics: 'Analytics',
      marketing: 'Advertising',
    },
  },
  out: [
    [
      'analytics.track',
      {
        messageId: 'ev1700000108-04c0218b',
        userId: 'us3r',
        anonymousId: 's3ss10n',
        event: 'product view',
        properties: {},
        timestamp: new Date(1700000108000),
        context: {
          consent: {
            categoryPreferences: {
              Analytics: true,
              Advertising: true,
            },
          },
        },
      },
    ],
  ],
};

/**
 * Consent not decided yet -- with settings.consent set, every mapped category
 * is sent, false for a key the event's consent lacks.
 */
export const consentUndecided: Flow.StepExample<Partial<Settings>> = {
  title: 'Consent undecided',
  description:
    'With settings.consent set, an event whose consent holds none of the mapped keys is sent with every mapped Segment category set to false, so Segment filters the destinations mapped to them.',
  in: getEvent('product view', {
    id: 'ev1700000125',
    timestamp: 1700000125000,
    user: { id: 'us3r', session: 's3ss10n' },
    consent: {},
  }),
  settings: {
    consent: {
      analytics: 'Analytics',
      marketing: 'Advertising',
    },
  },
  out: [
    [
      'analytics.track',
      {
        messageId: 'ev1700000125-04c0218b',
        userId: 'us3r',
        anonymousId: 's3ss10n',
        event: 'product view',
        properties: {},
        timestamp: new Date(1700000125000),
        context: {
          consent: {
            categoryPreferences: {
              Analytics: false,
              Advertising: false,
            },
          },
        },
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
        messageId: 'ev1700000123-04c0218b',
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
 * Segment forwards the event only to the destinations it names.
 */
export const integrationsRouting: Flow.StepExample<Partial<Settings>> = {
  title: 'Integrations routing',
  description:
    'settings.integrations is sent on every call: with All false and Mixpanel true, Segment forwards the event to Mixpanel only.',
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
        messageId: 'ev1700000124-04c0218b',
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
 * the visitor's IP reaches Segment as context.ip, the field it reads for
 * geolocation. Nothing is filled unless mapped.
 */
export const mappedContext: Flow.StepExample<Partial<Settings>> = {
  title: 'Mapped context',
  description:
    "settings.context maps the call's context from { ingest, event }: the IP from ingest.ip, else event.user.ip, is sent as context.ip, which Segment reads for geolocation.",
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
        messageId: 'ev1700000126-04c0218b',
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
 * No identity -- neither userId nor anonymousId resolves from the event, so
 * Segment cannot take it: the push fails with missing-input instead of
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
    description: `A ${name} event without userId or anonymousId cannot be sent to Segment: the push fails with missing-input instead of counting as delivered.`,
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

/** A silent rule without identify, group, page or screen calls nothing. */
export const silentRule: Flow.StepExample<Partial<Settings>> = {
  public: false,
  description:
    'A rule with silent: true and no identify, group, page or screen mapping sends nothing to Segment.',
  in: getEvent('page view', {
    timestamp: 1700000116000,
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
