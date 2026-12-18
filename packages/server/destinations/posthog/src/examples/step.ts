import type { Flow } from '@walkeros/core';
import { createEvent, getEvent } from '@walkeros/core';
import type { Config, Settings } from '../types';

/*
 * At push time the destination invokes methods on a `client` constructed
 * via `env.PostHog`. Each `out` tuple is `['PostHog.<method>', ...args]`
 * matching the underlying SDK signature. Multiple calls (identify +
 * capture, groupIdentify + capture) are expressed as a tuple list.
 */

/**
 * Default event forwarding - every walkerOS event becomes
 * client.capture({ distinctId, event, properties, timestamp }). With no
 * mapping and no include, properties is {}. distinctId falls back to
 * event.user.id.
 */
export const defaultCapture: Flow.StepExample<Partial<Settings>> = {
  title: 'Default capture',
  description:
    'A walker event becomes a PostHog capture call with the user id as distinctId, the event time as timestamp and no extra properties.',
  in: getEvent('product view', {
    id: 'ev1700000100',
    timestamp: 1700000100000,
  }),
  out: [
    [
      'PostHog.capture',
      {
        uuid: 'b8a7f21f-1a9f-8aa7-8480-8d16fb64c44c',
        timestamp: new Date(1700000100000),
        distinctId: 'us3r',
        event: 'product view',
        properties: {},
      },
    ],
  ],
};

/**
 * Capture with include - destination-level include flattens data and
 * globals sections into prefixed properties.
 */
export const captureWithInclude: Flow.StepExample<
  Partial<Settings>,
  Partial<Config>
> = {
  title: 'Capture with include',
  description:
    "With include: ['data', 'globals'] in the destination config, the data and globals sections are flattened into prefixed PostHog event properties.",
  in: getEvent('order complete', {
    id: 'ev1700000101',
    timestamp: 1700000101000,
  }),
  config: { include: ['data', 'globals'] },
  out: [
    [
      'PostHog.capture',
      {
        uuid: 'a5a5ede9-4f3b-85f4-b30f-3da8773fabfa',
        timestamp: new Date(1700000101000),
        distinctId: 'us3r',
        event: 'order complete',
        properties: {
          data_id: '0rd3r1d',
          data_currency: 'EUR',
          data_value: 462,
          data_tax: 73.76,
          data_shipping: 5.22,
          data_total: 467.22,
          globals_pagegroup: 'shop',
        },
      },
    ],
  ],
};

/**
 * Identify with $set and $set_once - per-event mapping fires
 * client.identify() with person properties. silent: true suppresses capture.
 */
export const identifyWithSetAndSetOnce: Flow.StepExample<Partial<Settings>> = {
  title: 'Identify with $set',
  description:
    'A user login fires PostHog identify with $set and $set_once person properties and skips the capture.',
  in: createEvent({
    name: 'user login',
    timestamp: 1700000102000,
    data: { plan: 'premium' },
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
            },
          },
          $set_once: {
            map: {
              first_login: 'timestamp',
            },
          },
        },
      },
    },
  },
  out: [
    [
      'PostHog.identify',
      {
        distinctId: 'new-user-123',
        properties: {
          $set: {
            plan: 'premium',
          },
          $set_once: {
            first_login: 1700000102000,
          },
        },
      },
    ],
  ],
};

/**
 * Group identify with properties - per-event mapping fires
 * client.groupIdentify() with group properties. silent: true suppresses capture.
 */
export const groupIdentifyWithProperties: Flow.StepExample<Partial<Settings>> =
  {
    title: 'Group identify',
    description:
      'A company update fires PostHog groupIdentify with group type, key, and associated group properties.',
    in: createEvent({
      name: 'company update',
      timestamp: 1700000103000,
      data: {
        company_id: 'company_123',
        company_name: 'Acme',
        plan: 'enterprise',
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
              },
            },
          },
        },
      },
    },
    out: [
      [
        'PostHog.groupIdentify',
        {
          groupType: 'company',
          groupKey: 'company_123',
          properties: {
            name: 'Acme',
            plan: 'enterprise',
          },
        },
      ],
    ],
  };

/**
 * Capture with group context - destination-level settings.group resolves
 * type + key (no properties). The capture call includes groups.
 */
export const captureWithGroupContext: Flow.StepExample<Partial<Settings>> = {
  title: 'Capture with group',
  description:
    "With settings.group mapping type to 'company' and key to 'globals.company_id', every PostHog capture call carries the resolved group.",
  in: getEvent('page view', {
    id: 'ev1700000104',
    timestamp: 1700000104000,
    globals: { pagegroup: 'docs', company_id: 'company_123' },
  }),
  settings: {
    group: {
      map: {
        type: { value: 'company' },
        key: 'globals.company_id',
      },
    },
  },
  out: [
    [
      'PostHog.capture',
      {
        uuid: 'c6a47305-44fc-8835-b15f-3f494c1f9e20',
        timestamp: new Date(1700000104000),
        distinctId: 'us3r',
        event: 'page view',
        properties: {},
        groups: { company: 'company_123' },
      },
    ],
  ],
};

/**
 * An event without user.id, user.hash or user.session is anonymous: its
 * distinctId is derived from the event id, like its uuid, and PostHog makes
 * no person profile for it.
 */
export const anonymousCapture: Flow.StepExample<Partial<Settings>> = {
  title: 'Anonymous capture',
  description:
    'An event without a user id, hash or session is sent as an anonymous PostHog event: a distinctId of its own, derived from the event id, and no person profile.',
  in: createEvent({
    name: 'product view',
    id: 'ev1700000120',
    timestamp: 1700000120000,
    user: {},
  }),
  out: [
    [
      'PostHog.capture',
      {
        uuid: 'b964e125-2916-8279-873d-fc8dbc039320',
        distinctId: 'b964e125-2916-8279-873d-fc8dbc039320',
        event: 'product view',
        properties: { $process_person_profile: false },
        timestamp: new Date(1700000120000),
      },
    ],
  ],
};

/**
 * An identify mapping gated on a consent the event does not grant names a
 * distinctId: only that mapping identifies the event, so the capture is
 * anonymous, never refilled from event.user.
 */
export const identifyDeniedSendsAnonymous: Flow.StepExample<Partial<Settings>> =
  {
    title: 'Identify denied',
    description:
      'An identify mapping gated on marketing consent, on an event that grants only analytics, makes no identify call and sends the capture anonymous instead of with the user id.',
    in: createEvent({
      name: 'user login',
      id: 'ev1700000121',
      timestamp: 1700000121000,
      consent: { analytics: true },
    }),
    mapping: {
      settings: {
        identify: {
          map: {
            distinctId: 'user.id',
            $set: { map: { plan: { value: 'premium' } } },
          },
          consent: { marketing: true },
        },
      },
    },
    out: [
      [
        'PostHog.capture',
        {
          uuid: 'f90f0a6e-4308-8845-af29-5163b257e8ca',
          distinctId: 'f90f0a6e-4308-8845-af29-5163b257e8ca',
          event: 'user login',
          properties: { $process_person_profile: false },
          timestamp: new Date(1700000121000),
        },
      ],
    ],
  };

/** The same with the consent gate on the distinctId alone. */
export const identityGateDeniedSendsAnonymous: Flow.StepExample<
  Partial<Settings>
> = {
  title: 'Distinct id denied',
  description:
    'A distinctId gated on marketing consent, on an event that grants only analytics, makes no identify call and sends the capture anonymous instead of with the user id.',
  in: createEvent({
    name: 'user login',
    id: 'ev1700000122',
    timestamp: 1700000122000,
    consent: { analytics: true },
  }),
  mapping: {
    settings: {
      identify: {
        map: {
          distinctId: { key: 'user.id', consent: { marketing: true } },
          $set: { map: { plan: { value: 'premium' } } },
        },
      },
    },
  },
  out: [
    [
      'PostHog.capture',
      {
        uuid: '642dd387-7aca-8b65-9e48-50b74f99418e',
        distinctId: '642dd387-7aca-8b65-9e48-50b74f99418e',
        event: 'user login',
        properties: { $process_person_profile: false },
        timestamp: new Date(1700000122000),
      },
    ],
  ],
};

/**
 * A revocation calls nothing on the PostHog client: the collector stops
 * sending, and the SDK stays on for events whose own consent still grants.
 */
export const consentRevokeCallsNothing: Flow.StepExample<
  Partial<Settings>,
  Partial<Config>
> = {
  public: false,
  description:
    'For a destination with config.consent { analytics: true }, revoking analytics makes no PostHog call: the collector stops sending events without their own analytics consent.',
  command: 'consent',
  in: { analytics: false },
  config: { consent: { analytics: true } },
  out: [],
};

/**
 * The silent identify rule of identifyWithSetAndSetOnce on an event without
 * user ids: no distinctId resolves, so no identify is made, and the rule
 * suppresses the capture, so nothing is sent.
 */
export const identifyWithoutUser: Flow.StepExample<Partial<Settings>> = {
  public: false,
  description:
    'A silent identify rule on an event without a user id sends nothing: PostHog takes no identify without a distinctId. An unmet mapping, not a failure, so the push returns normally.',
  in: {
    name: 'user login',
    entity: 'user',
    action: 'login',
    timestamp: 1700000107000,
  },
  mapping: identifyWithSetAndSetOnce.mapping,
  out: [],
};

/** A silent rule without identify or group mappings calls nothing. */
export const silentRule: Flow.StepExample<Partial<Settings>> = {
  public: false,
  description:
    'A rule with silent: true and no identify or group mapping sends nothing to PostHog.',
  in: getEvent('page view', { timestamp: 1700000105000 }),
  mapping: { silent: true },
  out: [],
};

/**
 * The silent group identify rule of groupIdentifyWithProperties on an event
 * without data: no group key resolves and the rule suppresses the capture,
 * so nothing is sent.
 */
export const groupIdentifyWithoutData: Flow.StepExample<Partial<Settings>> = {
  public: false,
  description:
    'A silent group rule whose key finds no data sends nothing: an unmet mapping, not a failure, so the push returns normally.',
  in: {
    name: 'company update',
    entity: 'company',
    action: 'update',
    timestamp: 1700000106000,
  },
  mapping: groupIdentifyWithProperties.mapping,
  out: [],
};
