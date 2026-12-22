import type { Flow } from '@walkeros/core';
import { createEvent, getEvent } from '@walkeros/core';
import type { Settings } from '../types';

/**
 * Klaviyo SDK step examples.
 *
 * At push time, the destination invokes the `klaviyo-api` SDK. The public
 * method paths users see on the client are:
 *
 *   - `eventsApi.createEvent(body)` - fires a metric event with inline profile
 *   - `profilesApi.createOrUpdateProfile(body)` - upserts a profile
 *
 * Each `out` is therefore `[['method.path', ...args], ...]` matching the
 * actual SDK call order. `identify` fires before the event. When the rule
 * uses `silent: true` or `ignore: true`, `out` is `[]` or the identify-only
 * list.
 */

/**
 * Default event forwarding -- eventsApi.createEvent() with event name and
 * inline profile. Email resolved from default settings.email = 'user.email'.
 */
export const defaultEvent: Flow.StepExample<Partial<Settings>> = {
  title: 'Default event',
  description:
    'An event is sent to Klaviyo as a metric with an inline profile resolved from the user email.',
  in: getEvent('product view', {
    id: 'a1b2c3d4e5f60100',
    timestamp: 1700000100000,
    user: { id: 'us3r', email: 'user@example.com' },
  }),
  out: [
    [
      'eventsApi.createEvent',
      {
        data: {
          type: 'event',
          attributes: {
            profile: {
              data: {
                type: 'profile',
                attributes: {
                  email: 'user@example.com',
                },
              },
            },
            metric: {
              data: {
                type: 'metric',
                attributes: { name: 'product view' },
              },
            },
            properties: {},
            time: new Date(1700000100000).toISOString(),
            uniqueId: 'a1b2c3d4e5f60100',
          },
        },
      },
    ],
  ],
};

/**
 * Mapped event name -- mapping.name renames the event to Klaviyo's expected
 * metric name for ecommerce reporting.
 */
export const mappedEventName: Flow.StepExample<Partial<Settings>> = {
  title: 'Viewed product',
  description:
    'A product view is mapped to the Klaviyo Viewed Product metric with properties such as product name and price.',
  in: getEvent('product view', {
    id: 'a1b2c3d4e5f60101',
    timestamp: 1700000101000,
    user: { id: 'us3r', email: 'user@example.com' },
    data: {
      name: 'USB Cable',
      id: 'PROD-1',
      price: 9.99,
      currency: 'EUR',
    },
  }),
  mapping: {
    name: 'Viewed Product',
    data: {
      map: {
        ProductName: 'data.name',
        ProductID: 'data.id',
        Price: 'data.price',
      },
    },
  },
  out: [
    [
      'eventsApi.createEvent',
      {
        data: {
          type: 'event',
          attributes: {
            profile: {
              data: {
                type: 'profile',
                attributes: {
                  email: 'user@example.com',
                },
              },
            },
            metric: {
              data: {
                type: 'metric',
                attributes: { name: 'Viewed Product' },
              },
            },
            properties: {
              ProductName: 'USB Cable',
              ProductID: 'PROD-1',
              Price: 9.99,
            },
            time: new Date(1700000101000).toISOString(),
            uniqueId: 'a1b2c3d4e5f60101',
          },
        },
      },
    ],
  ],
};

/**
 * Revenue event -- order complete with value and currency mapping. Sets value
 * and valueCurrency on the Klaviyo event for revenue tracking, and the order
 * id as the dedup key, which Canceled Order and Refunded Order refer to.
 */
export const revenueEvent: Flow.StepExample<Partial<Settings>> = {
  title: 'Placed order',
  description:
    'An order complete is sent to Klaviyo as Placed Order with its value and currency for revenue attribution, and the order id as the unique id Klaviyo deduplicates by.',
  in: getEvent('order complete', {
    id: 'a1b2c3d4e5f60102',
    timestamp: 1700000102000,
    user: { id: 'us3r', email: 'user@example.com' },
    data: {
      id: 'ORD-123',
      value: 99.99,
      currency: 'EUR',
      itemNames: ['Widget A', 'Widget B'],
    },
  }),
  mapping: {
    name: 'Placed Order',
    data: {
      map: {
        OrderId: 'data.id',
        ItemNames: 'data.itemNames',
      },
    },
    settings: {
      value: 'data.value',
      currency: 'data.currency',
      uniqueId: 'data.id',
    },
  },
  out: [
    [
      'eventsApi.createEvent',
      {
        data: {
          type: 'event',
          attributes: {
            profile: {
              data: {
                type: 'profile',
                attributes: {
                  email: 'user@example.com',
                },
              },
            },
            metric: {
              data: {
                type: 'metric',
                attributes: { name: 'Placed Order' },
              },
            },
            properties: {
              OrderId: 'ORD-123',
              ItemNames: ['Widget A', 'Widget B'],
            },
            time: new Date(1700000102000).toISOString(),
            value: 99.99,
            valueCurrency: 'EUR',
            uniqueId: 'ORD-123',
          },
        },
      },
    ],
  ],
};

/**
 * Per-event identify with silent -- user login fires
 * profilesApi.createOrUpdateProfile() only, no event tracked.
 */
export const userLoginIdentify: Flow.StepExample<Partial<Settings>> = {
  title: 'User login identify',
  description:
    'A user login upserts the Klaviyo profile with name, organization, and custom properties without firing an event.',
  in: createEvent({
    name: 'user login',
    id: 'a1b2c3d4e5f60103',
    timestamp: 1700000103000,
    user: {
      id: 'us3r',
      email: 'user@acme.com',
      firstName: 'Jane',
      lastName: 'Doe',
    },
    data: { company: 'Acme Corp', plan: 'premium' },
  }),
  mapping: {
    silent: true,
    settings: {
      identify: {
        map: {
          firstName: 'user.firstName',
          lastName: 'user.lastName',
          organization: 'data.company',
          properties: {
            map: {
              plan: 'data.plan',
            },
          },
        },
      },
    },
  },
  out: [
    [
      'profilesApi.createOrUpdateProfile',
      {
        data: {
          type: 'profile',
          attributes: {
            email: 'user@acme.com',
            firstName: 'Jane',
            lastName: 'Doe',
            organization: 'Acme Corp',
            properties: {
              plan: 'premium',
            },
          },
        },
      },
    ],
  ],
};

/**
 * Destination-level identify -- fires profilesApi.createOrUpdateProfile()
 * on first push when settings.identify resolves, then fires createEvent().
 */
export const destinationIdentify: Flow.StepExample<Partial<Settings>> = {
  title: 'Destination identify',
  description:
    'With settings.identify mapping user.firstName, the destination upserts the Klaviyo profile before the event, on the first push and again when the identifiers or the attributes change.',
  in: getEvent('page view', {
    id: 'a1b2c3d4e5f60104',
    timestamp: 1700000104000,
    user: { id: 'us3r', email: 'user@example.com', firstName: 'Jane' },
  }),
  settings: {
    identify: {
      map: {
        firstName: 'user.firstName',
      },
    },
  },
  out: [
    [
      'profilesApi.createOrUpdateProfile',
      {
        data: {
          type: 'profile',
          attributes: {
            email: 'user@example.com',
            firstName: 'Jane',
          },
        },
      },
    ],
    [
      'eventsApi.createEvent',
      {
        data: {
          type: 'event',
          attributes: {
            profile: {
              data: {
                type: 'profile',
                attributes: {
                  email: 'user@example.com',
                },
              },
            },
            metric: {
              data: {
                type: 'metric',
                attributes: { name: 'page view' },
              },
            },
            properties: {},
            time: new Date(1700000104000).toISOString(),
            uniqueId: 'a1b2c3d4e5f60104',
          },
        },
      },
    ],
  ],
};

/**
 * Email only -- no externalId. Klaviyo accepts email as sole identifier.
 */
export const emailOnly: Flow.StepExample<Partial<Settings>> = {
  title: 'Email only',
  description:
    'A newsletter subscribe event uses only the email address as the Klaviyo profile identifier, with no external id.',
  in: createEvent({
    name: 'newsletter subscribe',
    id: 'a1b2c3d4e5f60105',
    timestamp: 1700000105000,
    user: { email: 'subscriber@example.com' },
  }),
  out: [
    [
      'eventsApi.createEvent',
      {
        data: {
          type: 'event',
          attributes: {
            profile: {
              data: {
                type: 'profile',
                attributes: {
                  email: 'subscriber@example.com',
                },
              },
            },
            metric: {
              data: {
                type: 'metric',
                attributes: { name: 'newsletter subscribe' },
              },
            },
            properties: {},
            time: new Date(1700000105000).toISOString(),
            uniqueId: 'a1b2c3d4e5f60105',
          },
        },
      },
    ],
  ],
};

/**
 * User id only -- user.id is no external id unless settings.externalId maps
 * it, so the event names no profile.
 */
export const userIdOnly: Flow.StepExample<Partial<Settings>> = {
  public: false,
  description:
    'An event with only a user id names no Klaviyo profile, since no external id is sent unless mapped: the push fails with missing-input.',
  in: getEvent('product view', {
    id: 'a1b2c3d4e5f60109',
    timestamp: 1700000109000,
    user: { id: 'us3r' },
  }),
  out: [],
  outcome: { status: 'failed', code: 'missing-input', retryable: false },
};

/**
 * Wildcard ignore -- the event matches a mapping rule with ignore: true.
 * The destination fires zero API calls.
 */
export const wildcardIgnored: Flow.StepExample<Partial<Settings>> = {
  public: false,
  in: createEvent({
    name: 'debug noise',
    id: 'a1b2c3d4e5f60106',
    timestamp: 1700000106000,
    user: { id: 'us3r', email: 'user@example.com' },
  }),
  mapping: { ignore: true },
  out: [],
};

/**
 * Deduplicated order -- `settings.uniqueId` resolves Klaviyo's `unique_id`,
 * the key Klaviyo deduplicates on. Without it Klaviyo falls back to the
 * event time truncated to the second, which admits only one event per
 * profile per metric per second and silently drops or duplicates the rest.
 */
export const dedupedOrder: Flow.StepExample<Partial<Settings>> = {
  title: 'Deduplicated order',
  description:
    'An order carries a stable unique id so Klaviyo keeps only the first copy when the same order arrives from another producer.',
  in: getEvent('order complete', {
    id: 'a1b2c3d4e5f60107',
    timestamp: 1700000107000,
    user: { id: 'us3r', email: 'user@example.com' },
    data: { id: 'ORD-123', value: 49.5 },
  }),
  mapping: {
    name: 'Placed Order',
    data: { map: { OrderId: 'data.id' } },
    settings: { uniqueId: 'data.id' },
  },
  out: [
    [
      'eventsApi.createEvent',
      {
        data: {
          type: 'event',
          attributes: {
            profile: {
              data: {
                type: 'profile',
                attributes: {
                  email: 'user@example.com',
                },
              },
            },
            metric: {
              data: {
                type: 'metric',
                attributes: { name: 'Placed Order' },
              },
            },
            properties: { OrderId: 'ORD-123' },
            time: new Date(1700000107000).toISOString(),
            uniqueId: 'ORD-123',
          },
        },
      },
    ],
  ],
};

/**
 * Numeric dedup key -- order ids are commonly numbers. Coercing them keeps
 * the dedup key instead of dropping it, which would silently return Klaviyo
 * to its time-to-the-second fallback and re-admit duplicates.
 */
export const numericUniqueId: Flow.StepExample<Partial<Settings>> = {
  public: false,
  in: getEvent('order complete', {
    id: 'a1b2c3d4e5f60108',
    timestamp: 1700000108000,
    user: { id: 'us3r', email: 'user@example.com' },
    data: { id: 90210 },
  }),
  mapping: {
    name: 'Placed Order',
    settings: { uniqueId: 'data.id' },
  },
  out: [
    [
      'eventsApi.createEvent',
      {
        data: {
          type: 'event',
          attributes: {
            profile: {
              data: {
                type: 'profile',
                attributes: {
                  email: 'user@example.com',
                },
              },
            },
            metric: {
              data: {
                type: 'metric',
                attributes: { name: 'Placed Order' },
              },
            },
            properties: {},
            time: new Date(1700000108000).toISOString(),
            uniqueId: '90210',
          },
        },
      },
    ],
  ],
};

/** A silent rule sends nothing to Klaviyo. */
export const silentRule: Flow.StepExample = {
  public: false,
  description: 'A rule with silent: true sends nothing to Klaviyo.',
  in: getEvent('page view', {
    timestamp: 1700000990000,
    user: { email: 'user@example.com' },
  }),
  mapping: { silent: true },
  out: [],
};

/**
 * No identity -- Klaviyo needs a profile identifier for the event, so the
 * push fails with missing-input instead of counting as delivered. One per
 * event name above, so every example's event without identity has its
 * declared outcome.
 */
function withoutIdentity(name: string, timestamp: number): Flow.StepExample {
  const [entity, action] = name.split(' ');
  return {
    public: false,
    description: `A ${name} event without a profile identifier cannot be sent to Klaviyo: the push fails with missing-input instead of counting as delivered.`,
    in: { name, entity, action, timestamp },
    out: [],
    outcome: { status: 'failed', code: 'missing-input', retryable: false },
  };
}

export const noIdentityOrderComplete = withoutIdentity(
  'order complete',
  1700000991000,
);
export const noIdentityProductView = withoutIdentity(
  'product view',
  1700000991001,
);
export const noIdentityPageView = withoutIdentity('page view', 1700000991002);
export const noIdentityNewsletterSubscribe = withoutIdentity(
  'newsletter subscribe',
  1700000991003,
);
export const noIdentityUserLogin = withoutIdentity('user login', 1700000991004);
