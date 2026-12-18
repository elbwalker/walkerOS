import type { Flow, Mapping } from '@walkeros/core';
import { createEvent, getEvent } from '@walkeros/core';
import type { Config, Settings } from '../types';

/** A visitor whose ids meet Amplitude's minimum id length of 5. */
const user = { id: 'us3r-1d', device: 'c00k13', session: 's3ss10n' };

/**
 * Default event forwarding -- every walkerOS event becomes
 * amplitude.track(event.name, event_properties). With no mapping and
 * no destination-level include, event_properties is `{}`.
 */
export const defaultEventForwarding: Flow.StepExample<Partial<Settings>> = {
  title: 'Default event',
  description:
    "A walkerOS event forwarded as an Amplitude track call with the event name, empty properties, the event's id and time, and user.id and user.device as user_id and device_id (the default identify).",
  in: getEvent('product view', {
    id: 'ev1700000100',
    timestamp: 1700000100000,
    user,
  }),
  out: [
    [
      'amplitude.track',
      'product view',
      {},
      {
        insert_id: 'ev1700000100',
        time: 1700000100000,
        user_id: 'us3r-1d',
        device_id: 'c00k13',
      },
    ],
  ],
};

/**
 * Wildcard ignore -- walkerOS's standard way to drop events. The rule
 * matches but does nothing. The destination fires zero SDK calls.
 */
export const wildcardIgnored: Flow.StepExample<Partial<Settings>> = {
  public: false,
  in: createEvent({ name: 'debug noise', timestamp: 1700000101000 }),
  mapping: { ignore: true },
  out: [],
};

/**
 * The destination's config.include flattens the walkerOS `data` section
 * into prefixed event_properties on every push.
 */
export const destinationLevelInclude: Flow.StepExample<
  Partial<Settings>,
  Partial<Config>
> = {
  title: 'Include data section',
  description:
    "With include: ['data'] in the destination config, the event data section is flattened into prefixed event_properties on every track call.",
  in: getEvent('product view', {
    id: 'ev1700000102',
    timestamp: 1700000102000,
    user,
  }),
  config: { include: ['data'] },
  out: [
    [
      'amplitude.track',
      'product view',
      {
        data_id: 'ers',
        data_name: 'Everyday Ruck Snack',
        data_color: 'black',
        data_size: 'l',
        data_price: 420,
        data_currency: 'EUR',
      },
      {
        insert_id: 'ev1700000102',
        time: 1700000102000,
        user_id: 'us3r-1d',
        device_id: 'c00k13',
      },
    ],
  ],
};

/**
 * Destination-level settings.identify resolves per-event identity.
 * Unlike the web destination (which uses setUserId/setDeviceId/setSessionId),
 * server-side identity goes into EventOptions passed to every SDK call.
 *
 * user.session is 's3ss10n' (string). The destination deterministically
 * hashes non-numeric session strings via djb2.
 * djb2('s3ss10n') = 394324160.
 */
export const destinationLevelIdentify: Flow.StepExample<Partial<Settings>> = {
  title: 'Identify per event',
  description:
    "With settings.identify mapping user_id, device_id, and session_id to 'user.id', 'user.device', and 'user.session', every call carries them in its Amplitude EventOptions. A non-numeric session string is hashed to a stable number.",
  in: getEvent('page view', {
    id: 'ev1700000104',
    timestamp: 1700000104000,
    user,
  }),
  settings: {
    identify: {
      map: {
        user_id: 'user.id',
        device_id: 'user.device',
        session_id: 'user.session',
      },
    },
  },
  out: [
    [
      'amplitude.track',
      'page view',
      {},
      {
        insert_id: 'ev1700000104',
        time: 1700000104000,
        user_id: 'us3r-1d',
        device_id: 'c00k13',
        session_id: 394324160,
      },
    ],
  ],
};

/**
 * Per-event identify with the full operation vocabulary -- this is the
 * "user login" pattern: set user_id, enrich user properties. `silent: true`
 * suppresses the default amplitude.track() call because we're running
 * identity side effects only.
 *
 * Server-side, user_id is passed via EventOptions on identify().
 */
export const userLoginIdentify: Flow.StepExample<Partial<Settings>> = {
  title: 'User login identify',
  description:
    'A user login maps to amplitude.identify with set, setOnce, and add operations while the default track call is skipped.',
  in: createEvent({
    name: 'user login',
    id: 'ev1700000105',
    timestamp: 1700000105000,
    data: { plan: 'premium', company: 'Acme' },
    user: { id: 'new-user-123' },
  }),
  mapping: {
    silent: true,
    settings: {
      identify: {
        map: {
          user_id: 'user.id',
          set: {
            map: {
              plan: 'data.plan',
              company: 'data.company',
            },
          },
          setOnce: {
            map: {
              first_login: 'timestamp',
            },
          },
          add: {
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
      'amplitude.identify',
      {
        set: {
          plan: 'premium',
          company: 'Acme',
        },
        setOnce: {
          first_login: 1700000105000,
        },
        add: {
          login_count: 1,
        },
      },
      {
        insert_id: 'ev1700000105-identify',
        time: 1700000105000,
        user_id: 'new-user-123',
      },
    ],
  ],
};

/**
 * Single-product revenue -- resolves `settings.revenue` to one object and
 * fires one amplitude.revenue() call. Note the `{ key: "data.currency",
 * value: "EUR" }` fallback syntax: try data.currency, default to "EUR".
 *
 * The custom event has no data.currency, so the fallback fires.
 * `silent: true` suppresses the default track().
 */
export const subscriptionRenewRevenue: Flow.StepExample<Partial<Settings>> = {
  title: 'Subscription revenue',
  description:
    'A subscription renewal fires a single amplitude.revenue call with productId, price, and a currency fallback.',
  in: createEvent({
    name: 'subscription renew',
    id: 'ev1700000107',
    timestamp: 1700000107000,
    data: { id: 'sub_9f21', value: 9.99 },
    nested: [{ entity: 'plan', data: { id: 'plan-pro' } }],
    user,
  }),
  mapping: {
    silent: true,
    settings: {
      revenue: {
        map: {
          productId: 'nested.0.data.id',
          price: 'data.value',
          revenueType: { value: 'renewal' },
          currency: { key: 'data.currency', value: 'EUR' },
        },
      },
    },
  },
  out: [
    [
      'amplitude.revenue',
      {
        productId: 'plan-pro',
        price: 9.99,
        revenueType: 'renewal',
        currency: 'EUR',
      },
      {
        insert_id: 'ev1700000107-revenue-0',
        time: 1700000107000,
        user_id: 'us3r-1d',
        device_id: 'c00k13',
      },
    ],
  ],
};

/** One revenue item per nested product (an entry with a price). */
const productRevenue: Mapping.Value = {
  loop: [
    'nested',
    {
      condition: (value: unknown) => {
        const v = value as { data?: { price?: unknown } };
        return typeof v?.data?.price === 'number';
      },
      map: {
        productId: 'data.id',
        price: 'data.price',
        quantity: { key: 'data.quantity', value: 1 },
        revenueType: { value: 'purchase' },
        currency: { key: 'data.currency', value: 'EUR' },
      },
    },
  ],
};

/** The revenue calls of the default order's two products. */
const productRevenueCalls: Flow.StepOut = [
  [
    'amplitude.revenue',
    {
      productId: 'ers',
      price: 420,
      quantity: 1,
      revenueType: 'purchase',
      currency: 'EUR',
    },
    {
      insert_id: 'ev1700000108-revenue-0',
      time: 1700000108000,
      user_id: 'us3r-1d',
      device_id: 'c00k13',
    },
  ],
  [
    'amplitude.revenue',
    {
      productId: 'cc',
      price: 42,
      quantity: 1,
      revenueType: 'purchase',
      currency: 'EUR',
    },
    {
      insert_id: 'ev1700000108-revenue-1',
      time: 1700000108000,
      user_id: 'us3r-1d',
      device_id: 'c00k13',
    },
  ],
];

/**
 * Multi-product order -- the canonical Amplitude ecommerce pattern.
 * `revenue.loop: ["nested", { map: ... }]` iterates event.nested and
 * resolves one revenue item per entry. Each becomes a separate
 * amplitude.revenue() call. The order-level track() fires once with
 * include-based event_properties.
 *
 * The default "order complete" fixture has 3 nested entries: two
 * products (ers, cc) and one gift. Products have `data.price`; the
 * gift has only `data.name`. The `condition` on the loop inner value
 * filters to products only (price must be present).
 */
export const orderCompleteMultiProduct: Flow.StepExample<Partial<Settings>> = {
  title: 'Multi-product order',
  description:
    'An order with multiple nested products fires one amplitude.revenue per product plus a single track for the order.',
  in: getEvent('order complete', {
    id: 'ev1700000108',
    timestamp: 1700000108000,
    user,
  }),
  mapping: {
    include: ['data', 'globals'],
    settings: {
      revenue: productRevenue,
    },
  },
  out: [
    ...productRevenueCalls,
    [
      'amplitude.track',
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
      {
        insert_id: 'ev1700000108',
        time: 1700000108000,
        user_id: 'us3r-1d',
        device_id: 'c00k13',
      },
    ],
  ],
};

/**
 * The multi-product order with a mapped insert_id: the order id dedupes the
 * order's track call, while each revenue call keeps its own id, so Amplitude
 * keeps every product.
 */
export const mappedInsertIdOnTrack: Flow.StepExample<Partial<Settings>> = {
  title: 'Mapped insert_id',
  description:
    "With eventOptions mapping insert_id to 'data.id', the order's track call carries the order id as its insert_id, and each revenue call keeps the event id with its own suffix.",
  in: orderCompleteMultiProduct.in,
  mapping: {
    include: ['data', 'globals'],
    settings: {
      revenue: productRevenue,
      eventOptions: { map: { insert_id: 'data.id' } },
    },
  },
  out: [
    ...productRevenueCalls,
    [
      'amplitude.track',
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
      {
        insert_id: '0rd3r1d',
        time: 1700000108000,
        user_id: 'us3r-1d',
        device_id: 'c00k13',
      },
    ],
  ],
};

/**
 * Group assignment + group properties. Typically used for B2B products
 * where a user belongs to a company. Both SDK calls fire on the same rule.
 */
export const groupAssignmentWithProperties: Flow.StepExample<
  Partial<Settings>
> = {
  title: 'Group assignment',
  description:
    'A company update assigns the user to a group and sets group properties via setGroup plus groupIdentify.',
  in: createEvent({
    name: 'company update',
    id: 'ev1700000109',
    timestamp: 1700000109000,
    data: {
      company: 'Acme',
      industry: 'tech',
      employee_count: 50,
      founded_year: 2020,
    },
    user,
  }),
  mapping: {
    silent: true,
    settings: {
      group: {
        map: {
          type: { value: 'company' },
          name: 'data.company',
        },
      },
      groupIdentify: {
        map: {
          type: { value: 'company' },
          name: 'data.company',
          set: {
            map: {
              industry: 'data.industry',
              size: 'data.employee_count',
            },
          },
          setOnce: {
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
      'amplitude.setGroup',
      'company',
      'Acme',
      {
        insert_id: 'ev1700000109-group',
        time: 1700000109000,
        user_id: 'us3r-1d',
        device_id: 'c00k13',
      },
    ],
    [
      'amplitude.groupIdentify',
      'company',
      'Acme',
      {
        set: {
          industry: 'tech',
          size: 50,
        },
        setOnce: {
          founded: 2020,
        },
      },
      {
        insert_id: 'ev1700000109-groupIdentify',
        time: 1700000109000,
        user_id: 'us3r-1d',
        device_id: 'c00k13',
      },
    ],
  ],
};

/**
 * EventOptions mapping -- `settings.eventOptions` maps walkerOS fields to
 * Amplitude per-event metadata, here a fixed platform. Every call carries the
 * event's own time and id besides it.
 */
export const eventOptionsMapped: Flow.StepExample<Partial<Settings>> = {
  title: 'Event options',
  description:
    "With settings.eventOptions mapping platform to the value 'Web', each call carries it in its Amplitude EventOptions, next to the event's time and id.",
  in: getEvent('page view', {
    timestamp: 1700000110000,
    id: '1700000110abcdef',
    user,
  }),
  settings: {
    eventOptions: {
      map: {
        platform: { value: 'Web' },
      },
    },
  },
  out: [
    [
      'amplitude.track',
      'page view',
      {},
      {
        insert_id: '1700000110abcdef',
        time: 1700000110000,
        platform: 'Web',
        user_id: 'us3r-1d',
        device_id: 'c00k13',
      },
    ],
  ],
};

/**
 * Consent revoked -> no Amplitude call. walkerOS decides consent: after a
 * revocation it hands this destination no event without analytics consent,
 * so the SDK needs no opt-out of its own.
 */
export const consentRevokeCallsNothing: Flow.StepExample<
  Partial<Settings>,
  Partial<Config>
> = {
  title: 'Consent revoked',
  description:
    'With consent: { analytics: true } in the destination config, revoking analytics consent calls nothing at Amplitude: walkerOS stops sending events without analytics consent to the destination, so the SDK needs no opt-out.',
  command: 'consent',
  in: { analytics: false },
  config: { consent: { analytics: true } },
  out: [],
};

/** A silent rule without identify, group or revenue mappings calls nothing. */
export const silentRule: Flow.StepExample<Partial<Settings>> = {
  public: false,
  description:
    'A rule with silent: true and no identify, group or revenue mapping sends nothing to Amplitude.',
  in: getEvent('page view', { timestamp: 1700000110000 }),
  mapping: { silent: true },
  out: [],
};

/**
 * The silent group rule of groupAssignmentWithProperties on an event without
 * data: no group name resolves and the rule suppresses the track, so nothing
 * is sent.
 */
export const groupAssignmentWithoutData: Flow.StepExample<Partial<Settings>> = {
  public: false,
  description:
    'A silent group rule whose name finds no data sends nothing: an unmet mapping, not a failure, so the push returns normally.',
  in: {
    name: 'company update',
    entity: 'company',
    action: 'update',
    timestamp: 1700000111000,
  },
  mapping: groupAssignmentWithProperties.mapping,
  out: [],
};
