import type { Flow, WalkerOS } from '@walkeros/core';
import { createEvent, getEvent } from '@walkeros/core';
import type { Config, Settings } from '../types';

/**
 * Default event forwarding - every walkerOS event becomes
 * mixpanel.track(event.name, properties). With no mapping and no
 * destination-level include, properties is `{}`.
 */
export const defaultEventForwarding: Flow.StepExample<Partial<Settings>> = {
  title: 'Default track',
  description:
    'A walker event becomes a Mixpanel track call with the event name and empty properties.',
  in: getEvent('product view', { timestamp: 1700000100000 }),
  out: [['mixpanel.track', 'product view', {}]],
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
 * section into prefixed track() properties on every push.
 */
export const destinationLevelInclude: Flow.StepExample<
  Partial<Settings>,
  Partial<Config>
> = {
  title: 'Include data',
  description:
    "With include: ['data'] in the destination config, the event data section is flattened into prefixed Mixpanel track properties.",
  in: getEvent('product view', { timestamp: 1700000102000 }),
  config: { include: ['data'] },
  out: [
    [
      'mixpanel.track',
      'product view',
      {
        data_id: 'ers',
        data_name: 'Everyday Ruck Snack',
        data_color: 'black',
        data_size: 'l',
        data_price: 420,
        data_currency: 'EUR',
      },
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
      'mixpanel.track',
      'order complete',
      {
        globals_pagegroup: 'shop',
      },
    ],
  ],
};

/**
 * Destination-level settings.identify fires on the first push. The
 * destination resolves { distinctId } and calls mixpanel.identify(distinctId),
 * then tracks the result in runtime state. Subsequent pushes with unchanged
 * distinctId do NOT re-fire identify().
 */
export const destinationLevelIdentify: Flow.StepExample<Partial<Settings>> = {
  title: 'Destination identify',
  description:
    "With settings.identify mapping distinctId to 'user.id', the destination calls mixpanel.identify before the default track.",
  in: getEvent('page view', { timestamp: 1700000104000 }),
  settings: {
    identify: {
      map: {
        distinctId: 'user.id',
      },
    },
  },
  out: [
    ['mixpanel.identify', 'us3r'],
    ['mixpanel.track', 'page view', {}],
  ],
};

/**
 * Per-event identify + people operations - the canonical "user login"
 * pattern. `silent: true` suppresses the default mixpanel.track() call
 * because we're running identity side effects only.
 */
export const userLoginIdentifyAndPeople: Flow.StepExample<Partial<Settings>> = {
  title: 'User login identify',
  description:
    'A user login identifies the user and fires Mixpanel people set, set_once, and increment operations.',
  in: createEvent({
    name: 'user login',
    timestamp: 1700000105000,
    data: { plan: 'premium', company: 'Acme' },
    user: { id: 'new-user-123' },
  }),
  mapping: {
    silent: true,
    settings: {
      identify: {
        map: {
          distinctId: 'user.id',
        },
      },
      people: {
        map: {
          set: {
            map: {
              plan: 'data.plan',
              company: 'data.company',
            },
          },
          set_once: {
            map: {
              first_login: 'timestamp',
            },
          },
          increment: {
            map: {
              login_count: { value: 1 },
            },
          },
        },
      },
    },
  },
  out: [
    ['mixpanel.identify', 'new-user-123'],
    [
      'mixpanel.people.set',
      {
        plan: 'premium',
        company: 'Acme',
      },
    ],
    [
      'mixpanel.people.set_once',
      {
        first_login: 1700000105000,
      },
    ],
    [
      'mixpanel.people.increment',
      {
        login_count: 1,
      },
    ],
  ],
};

/**
 * Full people operation vocabulary - a user identify rule that exercises
 * set, set_once, increment, append, union, remove, and unset in a single
 * rule. `silent: true` because only side effects are needed.
 */
export const userIdentifyAllPeopleOperations: Flow.StepExample<
  Partial<Settings>
> = {
  title: 'All people operations',
  description:
    'A user identify exercises the full Mixpanel people vocabulary including set, increment, append, union, and remove.',
  in: createEvent({
    name: 'user identify',
    timestamp: 1700000106000,
    data: {
      page: '/docs/getting-started',
      removed_tag: 'trial',
      source: 'referral',
    },
    user: { id: 'us3r', name: 'Jane Doe' },
  }),
  mapping: {
    silent: true,
    settings: {
      people: {
        map: {
          set: {
            map: {
              name: 'user.name',
            },
          },
          set_once: {
            map: {
              signup_source: 'data.source',
            },
          },
          increment: {
            map: {
              page_views: { value: 1 },
            },
          },
          append: {
            map: {
              visited_pages: 'data.page',
            },
          },
          union: {
            map: {
              unique_tags: { value: ['active'] },
            },
          },
          remove: {
            map: {
              tags: 'data.removed_tag',
            },
          },
          unset: { value: ['old_plan'] },
        },
      },
    },
  },
  out: [
    ['mixpanel.people.set', { name: 'Jane Doe' }],
    ['mixpanel.people.set_once', { signup_source: 'referral' }],
    ['mixpanel.people.increment', { page_views: 1 }],
    ['mixpanel.people.append', { visited_pages: '/docs/getting-started' }],
    ['mixpanel.people.union', { unique_tags: ['active'] }],
    ['mixpanel.people.remove', { tags: 'trial' }],
    ['mixpanel.people.unset', ['old_plan']],
  ],
};

/**
 * people.delete_user - destructive operation. The resolved people object
 * uses `{ delete_user: true }` to trigger the call.
 */
export const accountDeleteUser: Flow.StepExample<Partial<Settings>> = {
  title: 'Delete user',
  description:
    'An account delete fires Mixpanel people.delete_user to remove the user profile from the project.',
  in: createEvent({ name: 'account delete', timestamp: 1700000107000 }),
  mapping: {
    silent: true,
    settings: {
      people: {
        map: {
          delete_user: { value: true },
        },
      },
    },
  },
  out: [['mixpanel.people.delete_user']],
};

/**
 * User logout - reset: true fires mixpanel.reset(), which clears all
 * persistence and generates a new anonymous distinct_id.
 */
export const userLogoutReset: Flow.StepExample<Partial<Settings>> = {
  title: 'User logout reset',
  description:
    'A user logout calls mixpanel.reset to clear persistence and generate a new anonymous distinct id.',
  in: createEvent({ name: 'user logout', timestamp: 1700000108000 }),
  mapping: {
    silent: true,
    settings: {
      reset: true,
    },
  },
  out: [['mixpanel.reset']],
};

/**
 * User-group association - settings.group resolves to { key, id } and
 * calls mixpanel.set_group(key, id). Fires default track too.
 */
export const userGroupAssociation: Flow.StepExample<Partial<Settings>> = {
  title: 'Group association',
  description:
    'A user login associates the user to a company group via mixpanel.set_group and fires the default track.',
  in: createEvent({
    name: 'user login',
    timestamp: 1700000109000,
    data: { company_id: 'acme-inc' },
    user: { id: 'user-456' },
  }),
  mapping: {
    settings: {
      group: {
        map: {
          key: { value: 'company_id' },
          id: 'data.company_id',
        },
      },
    },
  },
  out: [
    ['mixpanel.set_group', 'company_id', 'acme-inc'],
    ['mixpanel.track', 'user login', {}],
  ],
};

/**
 * Destination-level settings.group is resolved on every push, not at init:
 * mixpanel.set_group fires before each track call.
 */
export const destinationLevelGroup: Flow.StepExample<Partial<Settings>> = {
  public: false,
  in: getEvent('page view', { timestamp: 1700000111000 }),
  settings: {
    group: {
      map: {
        key: { value: 'company_id' },
        id: 'user.id',
      },
    },
  },
  out: [
    ['mixpanel.set_group', 'company_id', 'us3r'],
    ['mixpanel.track', 'page view', {}],
  ],
};

/**
 * Group profile properties - settings.groupProfile resolves to
 * { key, id, set?, set_once?, ... } and calls
 * mixpanel.get_group(key, id).set(...), .set_once(...), etc.: the
 * get_group call, then each call on the group it returns.
 */
export const companyUpdateGroupProfile: Flow.StepExample<Partial<Settings>> = {
  title: 'Group profile',
  description:
    'A company update sets Mixpanel group profile properties via get_group.set and get_group.set_once.',
  in: createEvent({
    name: 'company update',
    timestamp: 1700000110000,
    data: {
      company_id: 'acme-inc',
      company_name: 'Acme, Inc.',
      plan: 'enterprise',
      employee_count: 250,
      founded_year: 2010,
    },
  }),
  mapping: {
    silent: true,
    settings: {
      groupProfile: {
        map: {
          key: { value: 'company_id' },
          id: 'data.company_id',
          set: {
            map: {
              name: 'data.company_name',
              plan: 'data.plan',
              employee_count: 'data.employee_count',
            },
          },
          set_once: {
            map: {
              founded: 'data.founded_year',
            },
          },
        },
      },
    },
  },
  out: [
    ['mixpanel.get_group', 'company_id', 'acme-inc'],
    [
      'mixpanel.get_group.set',
      { name: 'Acme, Inc.', plan: 'enterprise', employee_count: 250 },
    ],
    ['mixpanel.get_group.set_once', { founded: 2010 }],
  ],
};

/**
 * Consent revoked → mixpanel.opt_out_tracking({ delete_user: false }). After
 * analytics consent is granted (Mixpanel loads and opts in), revoking it
 * stops sending and keeps the person's Mixpanel profile.
 */
export const consentRevokeOptOut: Flow.StepExample<
  Partial<Settings>,
  Partial<Config>
> = {
  title: 'Consent revoked',
  description:
    'With consent: { analytics: true } in the destination config, a walker consent command that denies analytics calls mixpanel.opt_out_tracking to stop event capture, keeping the profile.',
  command: 'consent',
  in: { analytics: false } as WalkerOS.Consent,
  config: { consent: { analytics: true } },
  out: [['mixpanel.opt_out_tracking', { delete_user: false }]],
};

/**
 * Consent revoked with deleteOnRevoke → the opt-out also deletes the
 * identified person's Mixpanel profile.
 */
export const consentRevokeDeleteUser: Flow.StepExample<
  Partial<Settings>,
  Partial<Config>
> = {
  title: 'Consent revoked, profile deleted',
  description:
    'With deleteOnRevoke: true in the settings, a walker consent command that denies analytics calls mixpanel.opt_out_tracking with delete_user, which deletes the identified profile.',
  command: 'consent',
  in: { analytics: false } as WalkerOS.Consent,
  settings: { deleteOnRevoke: true },
  config: { consent: { analytics: true } },
  out: [['mixpanel.opt_out_tracking', { delete_user: true }]],
};

/**
 * Consent granted → mixpanel.opt_in_tracking(), for a visitor not opted in
 * yet: Mixpanel tracks an $opt_in event with each opt-in.
 */
export const consentGrantOptIn: Flow.StepExample<
  Partial<Settings>,
  Partial<Config>
> = {
  title: 'Consent granted',
  description:
    'With consent: { analytics: true } in the destination config, a walker consent command that grants analytics calls mixpanel.opt_in_tracking.',
  command: 'consent',
  in: { analytics: true } as WalkerOS.Consent,
  config: { consent: { analytics: true } },
  out: [['mixpanel.opt_in_tracking']],
};

/** A silent rule sends no track call. */
export const pageViewSilent: Flow.StepExample<Partial<Settings>> = {
  public: false,
  description: 'A rule with silent: true sends no Mixpanel track call.',
  in: getEvent('page view', { timestamp: 1700000108000 }),
  mapping: { silent: true },
  out: [],
};

/**
 * The silent group profile rule of companyUpdateGroupProfile on an update
 * without data: no group key and id resolve and the rule suppresses the
 * track, so nothing is sent. A declared skip: an unmet mapping, not a
 * failure.
 */
export const companyUpdateWithoutData: Flow.StepExample<Partial<Settings>> = {
  public: false,
  description:
    'A silent rule whose group profile mapping finds no group sends nothing: an unmet mapping, not a failure, so the push returns normally.',
  in: { name: 'company update', entity: 'company', action: 'update' },
  mapping: companyUpdateGroupProfile.mapping,
  out: [],
};
