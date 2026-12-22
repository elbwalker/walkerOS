import type { Flow, WalkerOS } from '@walkeros/core';
import { createEvent, getEvent } from '@walkeros/core';
import type { Config, Settings } from '../types';

/**
 * Destination bootstrap.
 * Given the canonical apiKey setting, init calls analytics.load() with the
 * Segment writeKey and the walkerOS defaults (initialPageview: false,
 * useQueryString: false).
 * Reproduce by passing the same settings as the destination config.
 */
export const init: Flow.StepExample<Partial<Settings>> = {
  title: 'Initialization',
  description:
    'Destination bootstrap calls analytics.load with the Segment writeKey and the walkerOS defaults: no automatic page view and no query string API.',
  settings: {
    apiKey: 'test-project',
  },
  out: [
    [
      'analytics.load',
      { writeKey: 'test-project' },
      { initialPageview: false, useQueryString: false },
    ],
  ],
};

/**
 * Default event forwarding - every walkerOS event becomes
 * analytics.track(event.name, properties, options), with the event's own time
 * in the options. With no mapping and no destination-level include,
 * properties is `{}`.
 */
export const defaultEventForwarding: Flow.StepExample<Partial<Settings>> = {
  title: 'Default track',
  description:
    'A walker event becomes a Segment analytics.track call with the event name, empty properties and the time the event happened.',
  in: getEvent('product view', { timestamp: 1700000100000 }),
  out: [
    [
      'analytics.load.track',
      'product view',
      {},
      { timestamp: new Date(1700000100000).toISOString() },
    ],
  ],
};

/**
 * Wildcard ignore - walkerOS's standard way to drop events. The rule
 * matches but does nothing. The destination fires zero SDK calls.
 */
export const wildcardIgnored: Flow.StepExample<Partial<Settings>> = {
  public: false,
  in: createEvent({ name: 'debug noise', timestamp: 1700000101000 }),
  mapping: { ignore: true },
  out: [],
};

/**
 * Destination-level include (config.include) flattens the walkerOS `data`
 * section into prefixed properties on every push.
 */
export const destinationLevelInclude: Flow.StepExample<
  Partial<Settings>,
  Partial<Config>
> = {
  title: 'Include data',
  description:
    "With include: ['data'] in the destination config, the event data section is flattened into prefixed Segment track properties.",
  in: getEvent('product view', { timestamp: 1700000102000 }),
  config: { include: ['data'] },
  out: [
    [
      'analytics.load.track',
      'product view',
      {
        data_id: 'ers',
        data_name: 'Everyday Ruck Snack',
        data_color: 'black',
        data_size: 'l',
        data_price: 420,
        data_currency: 'EUR',
      },
      { timestamp: new Date(1700000102000).toISOString() },
    ],
  ],
};

/**
 * Per-rule include REPLACES the destination-level config.include for the
 * matched rule. Here destination-level sends `data`, but the rule
 * overrides it with `globals` only.
 */
export const ruleIncludeReplaces: Flow.StepExample<
  Partial<Settings>,
  Partial<Config>
> = {
  title: 'Rule include overrides',
  description:
    "With include: ['data'] in the destination config, the rule's include: ['globals'] replaces it, so this event forwards only globals.",
  in: getEvent('order complete', { timestamp: 1700000103000 }),
  config: { include: ['data'] },
  mapping: {
    include: ['globals'],
  },
  out: [
    [
      'analytics.load.track',
      'order complete',
      {
        globals_pagegroup: 'shop',
      },
      { timestamp: new Date(1700000103000).toISOString() },
    ],
  ],
};

/**
 * Destination-level settings.identify fires on the first push. The
 * destination resolves the mapping, calls analytics.identify(userId),
 * and records the value in runtime state. Subsequent pushes with the
 * same userId do NOT re-fire identify().
 */
export const destinationLevelIdentify: Flow.StepExample<Partial<Settings>> = {
  title: 'Destination identify',
  description:
    "With settings.identify mapping userId to 'user.id', the destination calls analytics.identify before the default track.",
  in: getEvent('page view', { timestamp: 1700000104000 }),
  settings: {
    identify: {
      map: {
        userId: 'user.id',
      },
    },
  },
  out: [
    [
      'analytics.load.identify',
      'us3r',
      {},
      { timestamp: new Date(1700000104000).toISOString() },
    ],
    [
      'analytics.load.track',
      'page view',
      {},
      { timestamp: new Date(1700000104000).toISOString() },
    ],
  ],
};

/**
 * Per-event identify with traits - the canonical "user login" pattern.
 * silent: true suppresses the default analytics.track() call because we're
 * running identity side effects only. Matches Segment Spec reserved traits
 * (name, plan, company) so downstream destinations recognize them.
 */
export const userLoginIdentify: Flow.StepExample<Partial<Settings>> = {
  title: 'User login identify',
  description:
    'A user login fires Segment analytics.identify with userId and reserved traits such as name, plan, and company.',
  in: createEvent({
    name: 'user login',
    timestamp: 1700000105000,
    data: { plan: 'premium', company_name: 'Acme', company_id: 'comp-456' },
    user: { id: 'new-user-123', name: 'Jane Doe' },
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
              company: {
                map: {
                  name: 'data.company_name',
                  id: 'data.company_id',
                },
              },
            },
          },
        },
      },
    },
  },
  out: [
    [
      'analytics.load.identify',
      'new-user-123',
      {
        name: 'Jane Doe',
        plan: 'premium',
        company: { name: 'Acme', id: 'comp-456' },
      },
      { timestamp: new Date(1700000105000).toISOString() },
    ],
  ],
};

/**
 * Profile update - omit userId. Segment's SDK uses the currently stored
 * userId and merges the traits into the existing trait set.
 */
export const userIdentifyTraitsOnly: Flow.StepExample<Partial<Settings>> = {
  title: 'Profile update',
  description:
    'A user identify calls Segment analytics.identify with traits and no userId to merge traits into the current profile.',
  in: createEvent({
    name: 'user identify',
    timestamp: 1700000106000,
    data: { avatar_url: 'https://example.com/avatar.png' },
    user: { id: 'us3r', name: 'Jane Q. Doe', phone: '+1234567890' },
  }),
  mapping: {
    silent: true,
    settings: {
      identify: {
        map: {
          traits: {
            map: {
              name: 'user.name',
              avatar: 'data.avatar_url',
              phone: 'user.phone',
            },
          },
        },
      },
    },
  },
  out: [
    [
      'analytics.load.identify',
      undefined,
      {
        name: 'Jane Q. Doe',
        avatar: 'https://example.com/avatar.png',
        phone: '+1234567890',
      },
      { timestamp: new Date(1700000106000).toISOString() },
    ],
  ],
};

/**
 * User logout - reset: true fires analytics.reset(), which clears userId,
 * anonymousId, traits, and generates a new anonymous ID.
 * silent: true because we're only running the reset side effect.
 */
export const userLogoutReset: Flow.StepExample<Partial<Settings>> = {
  title: 'User logout reset',
  description:
    'A user logout calls analytics.reset to clear userId, anonymousId, and traits then generate a new anonymous id.',
  in: createEvent({ name: 'user logout', timestamp: 1700000107000 }),
  mapping: {
    silent: true,
    settings: {
      reset: true,
    },
  },
  out: [['analytics.load.reset']],
};

/**
 * Per-event group assignment - company update event attaches the user
 * to a company and sets the company's traits in one call.
 */
export const companyUpdateGroup: Flow.StepExample<Partial<Settings>> = {
  title: 'Group company',
  description:
    'A company update fires Segment analytics.group with a groupId and traits for account-level tracking.',
  in: createEvent({
    name: 'company update',
    timestamp: 1700000108000,
    data: {
      company_id: 'comp-456',
      company_name: 'Acme',
      industry: 'tech',
      employees: 50,
      plan: 'enterprise',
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
              plan: 'data.plan',
            },
          },
        },
      },
    },
  },
  out: [
    [
      'analytics.load.group',
      'comp-456',
      {
        name: 'Acme',
        industry: 'tech',
        employees: 50,
        plan: 'enterprise',
      },
      { timestamp: new Date(1700000108000).toISOString() },
    ],
  ],
};

/**
 * Explicit page() call - the canonical Segment pattern for page views.
 * silent: true suppresses the default track() call; settings.page fires
 * analytics.page(category, name, properties) instead.
 */
export const pageViewAsPage: Flow.StepExample<Partial<Settings>> = {
  title: 'Page view',
  description:
    'A page view fires Segment analytics.page with category, name, and properties instead of a generic track.',
  in: getEvent('page view', {
    timestamp: 1700000109000,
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
      'analytics.load.page',
      'docs',
      'Getting Started',
      {
        section: 'tutorials',
      },
      { timestamp: new Date(1700000109000).toISOString() },
    ],
  ],
};

/**
 * Minimal page() call - settings.page: true sends the event time only and
 * relies on SDK auto-collection for the page itself.
 */
export const pageViewMinimal: Flow.StepExample<Partial<Settings>> = {
  title: 'Page view minimal',
  description:
    "A mapping with page: true fires analytics.page with only the event time, relying on Segment's auto-collection for the page.",
  in: getEvent('page view', { timestamp: 1700000110000 }),
  mapping: {
    silent: true,
    settings: {
      page: true,
    },
  },
  out: [
    [
      'analytics.load.page',
      null,
      null,
      {},
      { timestamp: new Date(1700000110000).toISOString() },
    ],
  ],
};

/**
 * Segment ecommerce spec - Order Completed event. One track() call with
 * a products array. Uses mapping.name to produce the Segment Spec name
 * and mapping.data to build the properties object including the nested
 * products loop. The loop filters via condition to products with prices.
 */
export const orderCompletedEcommerce: Flow.StepExample<Partial<Settings>> = {
  title: 'Order completed',
  description:
    'A completed order is mapped to the Segment Spec Order Completed event with a nested products array.',
  in: getEvent('order complete', { timestamp: 1700000111000 }),
  mapping: {
    name: 'Order Completed',
    data: {
      map: {
        order_id: 'data.id',
        currency: { key: 'data.currency', value: 'EUR' },
        shipping: 'data.shipping',
        tax: 'data.tax',
        total: ['data.total', 'data.value'],
        products: {
          loop: [
            'nested',
            {
              condition: (value: unknown) => {
                const v = value as { data?: { price?: unknown } };
                return typeof v?.data?.price === 'number';
              },
              map: {
                product_id: 'data.id',
                name: 'data.name',
                price: 'data.price',
                quantity: { key: 'data.quantity', value: 1 },
                currency: { key: 'data.currency', value: 'EUR' },
              },
            },
          ],
        },
      },
    },
  },
  out: [
    [
      'analytics.load.track',
      'Order Completed',
      {
        order_id: '0rd3r1d',
        currency: 'EUR',
        shipping: 5.22,
        tax: 73.76,
        total: 467.22,
        products: [
          {
            product_id: 'ers',
            name: 'Everyday Ruck Snack',
            price: 420,
            quantity: 1,
            currency: 'EUR',
          },
          {
            product_id: 'cc',
            name: 'Cool Cap',
            price: 42,
            quantity: 1,
            currency: 'EUR',
          },
        ],
      },
      { timestamp: new Date(1700000111000).toISOString() },
    ],
  ],
};

/**
 * Consent context forwarding - when the event has consent state,
 * the destination automatically stamps every track/identify/group/page
 * call with context.consent.categoryPreferences. settings.consent
 * remaps walkerOS keys to Segment category names.
 */
export const consentContextForwarded: Flow.StepExample<Partial<Settings>> = {
  title: 'Consent context',
  description:
    'With settings.consent mapping analytics to Analytics and marketing to Advertising, the event consent is stamped on every Segment call via context.consent.categoryPreferences for downstream filtering.',
  in: getEvent('product view', {
    timestamp: 1700000112000,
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
      'analytics.load.track',
      'product view',
      {},
      {
        timestamp: new Date(1700000112000).toISOString(),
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
 * No settings.consent: the event's consent state is not forwarded, so the
 * track call's options carry no consent (consent stamping is opt-in).
 */
export const consentContextOmitted: Flow.StepExample<Partial<Settings>> = {
  public: false,
  in: getEvent('product view', {
    timestamp: 1700000113000,
    consent: { analytics: true, marketing: false },
  }),
  out: [
    [
      'analytics.load.track',
      'product view',
      {},
      { timestamp: new Date(1700000113000).toISOString() },
    ],
  ],
};

/**
 * Consent revoked → no SDK call. The walkerOS consent gate handles
 * blocking subsequent events. The destination's on('consent') handler
 * is a no-op on revocation (Segment has no opt-out method).
 */
export const consentRevokeNoOp: Flow.StepExample<Partial<Settings>> = {
  public: false,
  description:
    'Segment has no opt-out and Analytics.js sends nothing on its own (initialPageview false), so a revocation makes no call: walkerOS stops the pushes of a consent-gated destination.',
  command: 'consent',
  in: { analytics: false } as WalkerOS.Consent,
  out: [],
};

/** A silent rule without settings of its own calls nothing. */
export const silentRule: Flow.StepExample<Partial<Settings>> = {
  public: false,
  description: 'A rule with silent: true and no settings calls nothing.',
  in: getEvent('page view', { timestamp: 1700000140000 }),
  mapping: { silent: true },
  out: [],
};

/**
 * The silent group rule of companyUpdateGroup on an update without data: no
 * groupId resolves, so nothing is sent. A declared skip: an unmet mapping,
 * not a failure.
 */
export const companyUpdateWithoutData: Flow.StepExample<Partial<Settings>> = {
  public: false,
  description:
    'A silent rule whose group mapping finds no groupId sends nothing: an unmet mapping, not a failure, so the push returns normally.',
  in: { name: 'company update', entity: 'company', action: 'update' },
  mapping: companyUpdateGroup.mapping,
  out: [],
};
