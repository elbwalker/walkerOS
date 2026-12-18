import type { Flow } from '@walkeros/core';
import { createEvent, getEvent } from '@walkeros/core';
import type { Config, Settings } from '../types';

/**
 * Mixpanel server SDK step examples.
 *
 * At push time, the destination calls the `mixpanel` Node SDK via the
 * client returned from `Mixpanel.init(...)`. Public method paths users
 * see on the client are:
 *
 *   - `mp.track(eventName, properties)`
 *   - `mp.import(eventName, time, properties)` (when `useImport: true`)
 *   - `mp.alias(distinctId, alias)` (fires before track)
 *   - `mp.people.{set,set_once,increment,append,union,remove,unset,delete_user}(...)`
 *   - `mp.groups.{set,set_once,union,remove,unset,delete_group}(...)`
 *
 * Each `out` is `[[callable, ...args], ...]`, the callable named as its
 * simulation path records it (`Mixpanel.init.track`). The one-time
 * `Mixpanel.init` call (fired during destination init) is not recorded.
 *
 * For events marked `silent: true` or `ignore: true`, `track()` does not
 * fire - only the side-effect calls (people/groups/alias) appear.
 */

/**
 * Default event forwarding - every walkerOS event becomes
 * mp.track(event.name, { distinct_id, ...properties }).
 * With default settings.identify resolving user.id.
 */
export const defaultEventForwarding: Flow.StepExample<Partial<Settings>> = {
  title: 'Default track',
  description:
    "With settings.identify mapping distinctId to 'user.id', a walkerOS event is forwarded to Mixpanel as a track call with that distinct_id. Every track carries the event id as $insert_id and its timestamp as time. Without identify the track call carries $device_id from user.device and $user_id from user.id instead, and Mixpanel derives distinct_id from them.",
  in: getEvent('product view', {
    timestamp: 1700000100000,
    id: 'ev1700000100',
  }),
  settings: {
    identify: {
      map: {
        distinctId: 'user.id',
      },
    },
  },
  out: [
    [
      'Mixpanel.init.track',
      'product view',
      { distinct_id: 'us3r', $insert_id: 'ev1700000100', time: 1700000100000 },
    ],
  ],
};

/**
 * Track with include - flattens walkerOS `data` section into
 * prefixed track() properties.
 */
export const trackWithInclude: Flow.StepExample<
  Partial<Settings>,
  Partial<Config>
> = {
  title: 'Track with include',
  description:
    "With settings.identify mapping distinctId to 'user.id' and include: ['data'] in the destination config, the event data section is flattened into prefixed Mixpanel track properties.",
  in: getEvent('product view', {
    timestamp: 1700000101000,
    id: 'ev1700000101',
  }),
  settings: {
    identify: {
      map: {
        distinctId: 'user.id',
      },
    },
  },
  config: { include: ['data'] },
  out: [
    [
      'Mixpanel.init.track',
      'product view',
      {
        distinct_id: 'us3r',
        $insert_id: 'ev1700000101',
        time: 1700000101000,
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
 * Per-event identify - mapping-level settings.identify overrides
 * destination-level default.
 */
export const perEventIdentify: Flow.StepExample<Partial<Settings>> = {
  title: 'Per-event identify',
  description:
    'A mapping-level identify overrides settings.identify and resolves the distinct_id from the event user.',
  in: createEvent({
    name: 'user login',
    timestamp: 1700000102000,
    id: 'ev1700000102',
    data: { plan: 'premium' },
    user: { id: 'resolved-id' },
  }),
  mapping: {
    settings: {
      identify: {
        map: {
          distinctId: 'user.id',
        },
      },
    },
  },
  out: [
    [
      'Mixpanel.init.track',
      'user login',
      {
        distinct_id: 'resolved-id',
        $insert_id: 'ev1700000102',
        time: 1700000102000,
      },
    ],
  ],
};

/**
 * Track with group - group key/id attached as track property.
 */
export const trackWithGroup: Flow.StepExample<Partial<Settings>> = {
  title: 'Track with group',
  description:
    "With settings.identify mapping distinctId to 'user.id', a group key and id are attached as a Mixpanel track property so the event is associated with a company or account.",
  in: getEvent('page view', {
    timestamp: 1700000103000,
    id: 'ev1700000103',
    data: { id: '/', company_id: 'acme' },
  }),
  settings: {
    identify: {
      map: {
        distinctId: 'user.id',
      },
    },
  },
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
    [
      'Mixpanel.init.track',
      'page view',
      {
        distinct_id: 'us3r',
        $insert_id: 'ev1700000103',
        time: 1700000103000,
        company_id: 'acme',
      },
    ],
  ],
};

/**
 * User login with people operations - silent: true suppresses track,
 * only identity + people side effects fire.
 */
export const userLoginPeopleSet: Flow.StepExample<Partial<Settings>> = {
  title: 'User login people',
  description:
    'A user login fires Mixpanel people.set, set_once, and increment operations without sending a track event.',
  in: createEvent({
    name: 'user login',
    timestamp: 1700000104000,
    id: 'ev1700000104',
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
    [
      'Mixpanel.init.people.set',
      'new-user-123',
      { plan: 'premium', company: 'Acme' },
    ],
    [
      'Mixpanel.init.people.set_once',
      'new-user-123',
      { first_login: 1700000104000 },
    ],
    ['Mixpanel.init.people.increment', 'new-user-123', { login_count: 1 }],
  ],
};

/**
 * Common people operation vocabulary - exercises set, set_once, increment,
 * append, union, remove, unset. (delete_user is intentionally not covered
 * by this example.)
 */
export const allPeopleOperations: Flow.StepExample<Partial<Settings>> = {
  title: 'Common people operations',
  description:
    'A user identify exercises the common Mixpanel people vocabulary: set, set_once, increment, append, union, remove, and unset. delete_user is not covered by this example.',
  in: createEvent({
    name: 'user identify',
    timestamp: 1700000105000,
    id: 'ev1700000105',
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
      identify: {
        map: {
          distinctId: 'user.id',
        },
      },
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
    ['Mixpanel.init.people.set', 'us3r', { name: 'Jane Doe' }],
    ['Mixpanel.init.people.set_once', 'us3r', { signup_source: 'referral' }],
    ['Mixpanel.init.people.increment', 'us3r', { page_views: 1 }],
    [
      'Mixpanel.init.people.append',
      'us3r',
      { visited_pages: '/docs/getting-started' },
    ],
    ['Mixpanel.init.people.union', 'us3r', { unique_tags: ['active'] }],
    ['Mixpanel.init.people.remove', 'us3r', { tags: 'trial' }],
    ['Mixpanel.init.people.unset', 'us3r', ['old_plan']],
  ],
};

/**
 * Group profile operations - settings.groupProfile with set and set_once.
 */
export const companyGroupProfile: Flow.StepExample<Partial<Settings>> = {
  title: 'Group profile',
  description:
    'A company update sets Mixpanel group profile properties via groups.set and groups.set_once.',
  in: createEvent({
    name: 'company update',
    timestamp: 1700000106000,
    id: 'ev1700000106',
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
    [
      'Mixpanel.init.groups.set',
      'company_id',
      'acme-inc',
      { name: 'Acme, Inc.', plan: 'enterprise', employee_count: 250 },
    ],
    [
      'Mixpanel.init.groups.set_once',
      'company_id',
      'acme-inc',
      { founded: 2010 },
    ],
  ],
};

/**
 * Historical import - useImport: true uses mp.import() instead of mp.track().
 */
export const historicalImport: Flow.StepExample<Partial<Settings>> = {
  title: 'Historical import',
  description:
    "With settings.useImport: true and settings.identify mapping distinctId to 'user.id', the event goes through Mixpanel's /import with its timestamp and its id as $insert_id, for backfilling historical Mixpanel data. The /import endpoint also needs settings.secret, here the project token: without it every event fails.",
  in: getEvent('order complete', {
    timestamp: 1700000107000,
    id: 'ev1700000107',
    data: {
      value: 99.99,
    },
  }),
  settings: {
    useImport: true,
    secret: 'token',
    identify: {
      map: {
        distinctId: 'user.id',
      },
    },
  },
  out: [
    [
      'Mixpanel.init.import',
      'order complete',
      1700000107000,
      { distinct_id: 'us3r', $insert_id: 'ev1700000107' },
    ],
  ],
};

/**
 * No identify and no walkerOS user id: distinct_id is the empty string, as
 * Mixpanel prescribes for an event without a user.
 */
export const trackWithoutUser: Flow.StepExample<Partial<Settings>> = {
  title: 'Track without a user',
  description:
    "An event with no identify and neither user.device nor user.id goes out with distinct_id '', so Mixpanel files it under no user instead of building one from the server's IP.",
  in: getEvent('product view', {
    timestamp: 1700000120000,
    id: 'ev1700000120',
    user: {},
  }),
  settings: {},
  out: [
    [
      'Mixpanel.init.track',
      'product view',
      { distinct_id: '', $insert_id: 'ev1700000120', time: 1700000120000 },
    ],
  ],
};

/** The same for /import: distinct_id '' and the event id as $insert_id. */
export const importWithoutUser: Flow.StepExample<Partial<Settings>> = {
  title: 'Import without a user',
  description:
    "With settings.useImport: true, an event with neither user.device nor user.id goes to /import with distinct_id '' and its id as $insert_id. The /import endpoint also needs settings.secret, here the project token.",
  in: getEvent('order complete', {
    timestamp: 1700000121000,
    id: 'ev1700000121',
    user: {},
  }),
  settings: { useImport: true, secret: 'token' },
  out: [
    [
      'Mixpanel.init.import',
      'order complete',
      1700000121000,
      { distinct_id: '', $insert_id: 'ev1700000121' },
    ],
  ],
};

/**
 * Alias - legacy identity merge. Fires mp.alias before track.
 */
export const aliasBeforeTrack: Flow.StepExample<Partial<Settings>> = {
  title: 'Alias before track',
  description:
    'A user login merges a prior anonymous id into the new user id via mp.alias before sending the track event.',
  in: createEvent({
    name: 'user login',
    timestamp: 1700000108000,
    id: 'ev1700000108',
    data: { anon_id: 'anon-789' },
    user: { id: 'new-user-456' },
  }),
  mapping: {
    settings: {
      identify: {
        map: {
          distinctId: 'user.id',
          alias: 'data.anon_id',
        },
      },
    },
  },
  out: [
    ['Mixpanel.init.alias', 'new-user-456', 'anon-789'],
    [
      'Mixpanel.init.track',
      'user login',
      {
        distinct_id: 'new-user-456',
        $insert_id: 'ev1700000108',
        time: 1700000108000,
      },
    ],
  ],
};

/**
 * Wildcard ignore - the rule matches but does nothing.
 */
export const wildcardIgnored: Flow.StepExample<Partial<Settings>> = {
  public: false,
  in: createEvent({
    name: 'debug noise',
    timestamp: 1700000109000,
    id: 'ev1700000109',
  }),
  mapping: { ignore: true },
  out: [],
};

/** A silent rule sends nothing to Mixpanel. */
export const silentRule: Flow.StepExample = {
  public: false,
  description: 'A rule with silent: true sends nothing to Mixpanel.',
  in: getEvent('page view', { timestamp: 1700000990000, id: 'ev1700000990' }),
  mapping: { silent: true },
  out: [],
};

/**
 * The event of a people or group profile example without the data its rule
 * reads: no distinct id and no group key resolve, so there is nothing to
 * address. A rule that only addresses profiles has nothing else to send, so
 * it returns normally; that is a declared skip, not a failure.
 */
function skipWithoutInput(
  target: Flow.StepExample<Partial<Settings>>,
  name: string,
  timestamp: number,
): Flow.StepExample<Partial<Settings>> {
  const [entity, action] = name.split(' ');
  return {
    public: false,
    description: `A ${name} event without the data its rule reads has no profile or group to address: nothing is sent, and that is not a failure.`,
    in: { name, entity, action, timestamp, id: `ev${timestamp / 1000}` },
    mapping: target.mapping,
    out: [],
  };
}

export const userLoginPeopleSetSkip = skipWithoutInput(
  userLoginPeopleSet,
  'user login',
  1700000991000,
);
export const allPeopleOperationsSkip = skipWithoutInput(
  allPeopleOperations,
  'user identify',
  1700000992000,
);
export const companyGroupProfileSkip = skipWithoutInput(
  companyGroupProfile,
  'company update',
  1700000993000,
);

/**
 * Mixpanel's answer while test is on. The flag is an init option, so the SDK
 * adds test=1 to each request's query; no recorded call shows it.
 */
export const testModeAnswer: Flow.StepExample<Partial<Settings>> = {
  public: false,
  title: 'Test mode',
  description:
    'With test on, the SDK adds test=1 to every request; Mixpanel answers status 1 as for any valid event (the SDK asks for its verbose answer) and records it in the project like any other. The push counts as done.',
  settings: { test: true },
  in: getEvent('product view', {
    timestamp: 1700000994000,
    id: 'ev1700000994',
  }),
  respond: { status: 200, body: { status: 1, error: null } },
};
