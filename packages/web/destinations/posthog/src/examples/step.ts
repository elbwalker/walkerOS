import type { Flow, WalkerOS } from '@walkeros/core';
import { createEvent, getEvent } from '@walkeros/core';
import type { Config, Settings } from '../types';

/**
 * Default event forwarding - every walkerOS event becomes
 * posthog.capture(event.name, properties, { timestamp }), in the event's own
 * time. With no mapping and no destination-level include, properties is `{}`.
 */
export const defaultEventForwarding: Flow.StepExample<Partial<Settings>> = {
  title: 'Default capture',
  description:
    'A walker event becomes a PostHog capture call with the event name and empty properties.',
  in: getEvent('product view', { timestamp: 1700000100000 }),
  out: [
    [
      'posthog.capture',
      'product view',
      {},
      { timestamp: new Date(1700000100000) },
    ],
  ],
};

/**
 * A page view as PostHog's $pageview, which its web analytics reads;
 * posthog-js adds the page's $current_url.
 */
export const pageViewAsPageview: Flow.StepExample<Partial<Settings>> = {
  title: 'Page view as $pageview',
  description:
    'A rule named $pageview sends walkerOS page views as PostHog pageviews, so its web analytics fills.',
  in: getEvent('page view', { timestamp: 1700000110000 }),
  mapping: { name: '$pageview' },
  out: [
    [
      'posthog.capture',
      '$pageview',
      {},
      { timestamp: new Date(1700000110000) },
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
 * Destination-level include (config.include) flattens the walkerOS `data` section
 * into prefixed capture() properties on every push.
 */
export const destinationLevelInclude: Flow.StepExample<
  Partial<Settings>,
  Partial<Config>
> = {
  title: 'Include data',
  description:
    "With include: ['data'] in the destination config, the event data section is flattened into prefixed PostHog capture properties.",
  in: getEvent('product view', { timestamp: 1700000102000 }),
  config: { include: ['data'] },
  out: [
    [
      'posthog.capture',
      'product view',
      {
        data_id: 'ers',
        data_name: 'Everyday Ruck Snack',
        data_color: 'black',
        data_size: 'l',
        data_price: 420,
        data_currency: 'EUR',
      },
      { timestamp: new Date(1700000102000) },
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
      'posthog.capture',
      'order complete',
      {
        globals_pagegroup: 'shop',
      },
      { timestamp: new Date(1700000103000) },
    ],
  ],
};

/**
 * Destination-level settings.identify fires on the first push (once the
 * state cache is empty). The destination calls posthog.identify() and
 * tracks the resolved distinctId in runtime state; subsequent pushes
 * with unchanged values do NOT re-fire identify().
 *
 * With NO $set/$set_once keys in the resolved object, posthog.identify
 * is called with just the distinctId.
 */
export const destinationLevelIdentify: Flow.StepExample<Partial<Settings>> = {
  title: 'Destination identify',
  description:
    "With settings.identify mapping distinctId to 'user.id', the destination calls posthog.identify before the default capture.",
  in: getEvent('page view', { timestamp: 1700000104000 }),
  settings: {
    identify: {
      map: {
        distinctId: 'user.id',
      },
    },
  },
  out: [
    ['posthog.identify', 'us3r'],
    [
      'posthog.capture',
      'page view',
      {},
      { timestamp: new Date(1700000104000) },
    ],
  ],
};

/**
 * Per-event identify with the full PostHog identity vocabulary.
 * This is the "user login" pattern: set a new distinctId and enrich
 * person properties. `silent: true` suppresses the default posthog.capture()
 * call because we're running identity side effects only.
 *
 * PostHog identify signature:
 *   posthog.identify(distinctId, $set, $set_once)
 */
export const userLoginIdentify: Flow.StepExample<Partial<Settings>> = {
  title: 'User login identify',
  description:
    'A user login fires PostHog identify with $set and $set_once person properties, skipping the capture.',
  in: createEvent({
    name: 'user login',
    timestamp: 1700000105000,
    data: { plan: 'premium', company: 'Acme', source: 'organic' },
    user: { id: 'new-user-123' },
  }),
  mapping: {
    silent: true,
    settings: {
      identify: {
        map: {
          distinctId: 'user.id',
          $set: {
            map: {
              plan: 'data.plan',
              company: 'data.company',
            },
          },
          $set_once: {
            map: {
              first_login: 'timestamp',
              signup_source: 'data.source',
            },
          },
        },
      },
    },
  },
  out: [
    [
      'posthog.identify',
      'new-user-123',
      {
        plan: 'premium',
        company: 'Acme',
      },
      {
        first_login: 1700000105000,
        signup_source: 'organic',
      },
    ],
  ],
};

/**
 * Person-properties-only update - when the resolved identify object has
 * NO `distinctId` key, the destination calls setPersonProperties($set, $set_once)
 * instead of identify(). This is the person-properties pattern: enrich
 * user properties without changing identity.
 *
 * `silent` defaults to false here - we intentionally ALSO capture a
 * "user identify" event so it shows up in PostHog's event stream.
 */
export const userIdentifySetPersonProperties: Flow.StepExample<
  Partial<Settings>
> = {
  title: 'Set person properties',
  description:
    'A user identify calls setPersonProperties to enrich the PostHog profile without changing identity.',
  in: createEvent({
    name: 'user identify',
    timestamp: 1700000106000,
    data: { avatar_url: 'https://example.com/avatar.png' },
    user: { id: 'us3r', name: 'Jane Doe' },
  }),
  mapping: {
    settings: {
      identify: {
        map: {
          $set: {
            map: {
              name: 'user.name',
              avatar: 'data.avatar_url',
            },
          },
        },
      },
    },
  },
  out: [
    [
      'posthog.setPersonProperties',
      {
        name: 'Jane Doe',
        avatar: 'https://example.com/avatar.png',
      },
      undefined,
    ],
    [
      'posthog.capture',
      'user identify',
      {},
      { timestamp: new Date(1700000106000) },
    ],
  ],
};

/**
 * User logout - reset: true fires posthog.reset(), which clears the
 * distinct ID and generates a new anonymous one. `silent: true` because
 * we're only running the reset side effect, no default capture().
 */
export const userLogoutReset: Flow.StepExample<Partial<Settings>> = {
  title: 'User logout reset',
  description:
    'A user logout calls posthog.reset to clear the distinct id and generate a new anonymous one.',
  in: createEvent({ name: 'user logout', timestamp: 1700000107000 }),
  mapping: {
    silent: true,
    settings: {
      reset: true,
    },
  },
  out: [['posthog.reset']],
};

/**
 * Group assignment + group properties. PostHog's group analytics (paid)
 * aggregates events by company / team / project. The destination resolves
 * `settings.group` to { type, key, properties? } and calls
 * posthog.group(type, key, properties). `silent: true` keeps this a
 * pure side-effect rule - no "company update" capture().
 */
export const groupAssignmentWithProperties: Flow.StepExample<
  Partial<Settings>
> = {
  title: 'Group assignment',
  description:
    'A company update assigns the user to a PostHog group and sets group properties via posthog.group.',
  in: createEvent({
    name: 'company update',
    timestamp: 1700000108000,
    data: {
      company_id: 'company_123',
      company_name: 'Acme',
      plan: 'enterprise',
      size: 50,
    },
  }),
  mapping: {
    silent: true,
    settings: {
      group: {
        map: {
          type: { value: 'company' },
          key: 'data.company_id',
          properties: {
            map: {
              name: 'data.company_name',
              plan: 'data.plan',
              employee_count: 'data.size',
            },
          },
        },
      },
    },
  },
  out: [
    [
      'posthog.group',
      'company',
      'company_123',
      {
        name: 'Acme',
        plan: 'enterprise',
        employee_count: 50,
      },
    ],
  ],
};

/**
 * Order complete - PostHog has no dedicated revenue API. Revenue tracking
 * is just a capture() call with the revenue properties in data. This
 * example pairs `include: ["data", "globals"]` with a destination-level
 * capture. The order total, shipping, currency, etc. all become
 * data_* properties on the PostHog event.
 */
export const orderCompleteWithInclude: Flow.StepExample<Partial<Settings>> = {
  title: 'Order complete',
  description:
    'An order complete captures order data and globals as prefixed properties for revenue analysis in PostHog.',
  in: getEvent('order complete', { timestamp: 1700000109000 }),
  mapping: {
    include: ['data', 'globals'],
  },
  out: [
    [
      'posthog.capture',
      'order complete',
      {
        data_id: '0rd3r1d',
        data_currency: 'EUR',
        data_value: 462,
        data_tax: 73.76,
        data_shipping: 5.22,
        data_total: 467.22,
        globals_pagegroup: 'shop',
      },
      { timestamp: new Date(1700000109000) },
    ],
  ],
};

/**
 * Consent revoked → posthog.opt_out_capturing(). The destination checks
 * the consent key declared in config.consent (here "analytics") and
 * toggles accordingly. opt_out_capturing() stops capture, session
 * replay, AND survey rendering.
 *
 * Uses the canonical StepExample.command='consent' pattern: the test
 * runner dispatches via elb('walker consent', in) instead of pushing
 * an event.
 */
export const consentRevokeOptOut: Flow.StepExample<
  Partial<Settings>,
  Partial<Config>
> = {
  title: 'Consent revoked',
  description:
    'With consent: { analytics: true } in the destination config, a walker consent command that denies analytics calls posthog.opt_out_capturing to stop capture and replay.',
  command: 'consent',
  in: { analytics: false } as WalkerOS.Consent,
  config: { consent: { analytics: true } },
  out: [['posthog.opt_out_capturing']],
};

/**
 * Consent granted → posthog.opt_in_capturing(). Called without arguments
 * by default (the SDK fires its own $opt_in event).
 */
export const consentGrantOptIn: Flow.StepExample<
  Partial<Settings>,
  Partial<Config>
> = {
  title: 'Consent granted',
  description:
    'With consent: { analytics: true } in the destination config, a walker consent command that grants analytics calls posthog.opt_in_capturing.',
  command: 'consent',
  in: { analytics: true } as WalkerOS.Consent,
  config: { consent: { analytics: true } },
  out: [['posthog.opt_in_capturing']],
};

/**
 * cookieless_mode 'on_reject' waits for an opt-in or opt-out call. An
 * ungated destination makes it from optIn: a grant opts in, a denial opts
 * out and PostHog captures cookieless.
 */
export const cookielessOnRejectOptIn: Flow.StepExample<Partial<Settings>> = {
  title: 'Cookieless until consent',
  description:
    "With cookieless_mode 'on_reject' and optIn: { analytics: true } in the settings of a destination without config.consent, a walker consent command that grants analytics calls posthog.opt_in_capturing; a denial calls opt_out_capturing and PostHog captures cookieless.",
  command: 'consent',
  in: { analytics: true } as WalkerOS.Consent,
  settings: { cookieless_mode: 'on_reject', optIn: { analytics: true } },
  out: [['posthog.opt_in_capturing']],
};

/** A silent rule sends no capture call. */
export const pageViewSilent: Flow.StepExample<Partial<Settings>> = {
  public: false,
  description: 'A rule with silent: true sends no PostHog capture call.',
  in: getEvent('page view', { timestamp: 1700000109000 }),
  mapping: { silent: true },
  out: [],
};

/**
 * The silent group rule of groupAssignmentWithProperties on an update
 * without data: no group type and key resolve and the rule suppresses the
 * capture, so nothing is sent. A declared skip: an unmet mapping, not a
 * failure.
 */
export const companyUpdateWithoutData: Flow.StepExample<Partial<Settings>> = {
  public: false,
  description:
    'A silent rule whose group mapping finds no group sends nothing: an unmet mapping, not a failure, so the push returns normally.',
  in: { name: 'company update', entity: 'company', action: 'update' },
  mapping: groupAssignmentWithProperties.mapping,
  out: [],
};
