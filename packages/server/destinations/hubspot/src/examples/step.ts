import type { Flow } from '@walkeros/core';
import { createEvent, getEvent } from '@walkeros/core';
import type { Settings } from '../types';

/**
 * HubSpot SDK step examples.
 *
 * At push time, the destination invokes the `@hubspot/api-client` SDK, the
 * env's `client`. The method paths a simulation records are:
 *
 *   - `client.events.send.basicApi.send(eventRequest)` - fires an event
 *   - `client.events.send.batchApi.send({ inputs: [...] })` - flushes a batch
 *   - `client.crm.contacts.basicApi.update(id, data, idProperty)` - contact
 *     update
 *
 * Each `out` is therefore a list of tuples `[['method.path', ...args], ...]`
 * matching the actual SDK call order. `identify` fires before the event.
 * When the destination skips an event (`silent: true`, `ignore: true`, or
 * missing identity), `out` is `[]`.
 */

/** The event name prefix every out below carries. */
const eventNamePrefix = 'pe12345678_';

/**
 * Default event forwarding -- events.send.basicApi.send() with auto-generated
 * event name. Email resolved from default settings.email = 'user.email'.
 */
export const defaultEvent: Flow.StepExample<Partial<Settings>> = {
  title: 'Default event',
  description:
    'A walker event is sent to HubSpot as a custom behavioral event keyed by the user email.',
  in: getEvent('product view', {
    id: 'b1a2b3c4d5e60100',
    timestamp: 1700000100000,
    user: { email: 'user@example.com' },
  }),
  settings: { eventNamePrefix },
  out: [
    [
      'client.events.send.basicApi.send',
      {
        eventName: 'pe12345678_product_view',
        email: 'user@example.com',
        uuid: '749c59a4-7612-817d-9eb0-ebef5d1b0a8a',
        occurredAt: new Date(1700000100000),
        properties: {},
      },
    ],
  ],
};

/**
 * Mapped event name -- mapping.settings.eventName overrides the auto-generated
 * name. The prefix is still prepended.
 */
export const mappedEventName: Flow.StepExample<Partial<Settings>> = {
  title: 'Custom event name',
  description:
    'A mapping supplies a custom HubSpot event name and maps order data into properties for the behavioral event.',
  in: getEvent('order complete', {
    id: 'b1a2b3c4d5e60101',
    timestamp: 1700000101000,
    user: { email: 'user@example.com' },
    data: { value: 99.5, currency: 'EUR', id: 'ord-123' },
  }),
  settings: { eventNamePrefix },
  mapping: {
    name: 'order complete',
    settings: {
      eventName: 'purchase_completed',
      properties: {
        map: {
          revenue: 'data.value',
          currency: 'data.currency',
          order_id: 'data.id',
        },
      },
    },
  },
  out: [
    [
      'client.events.send.basicApi.send',
      {
        eventName: 'pe12345678_purchase_completed',
        email: 'user@example.com',
        uuid: 'e4b59c8b-be32-8ed6-a57c-6df899783bae',
        occurredAt: new Date(1700000101000),
        properties: {
          revenue: '99.5',
          currency: 'EUR',
          order_id: 'ord-123',
        },
      },
    ],
  ],
};

/**
 * Mapped data -- the rule's data is sent as properties; settings.properties
 * win over it.
 */
export const dataProperties: Flow.StepExample<Partial<Settings>> = {
  title: 'Mapped data as properties',
  description:
    'The data a rule maps is sent as HubSpot event properties, each as a string, and settings.properties override the same name.',
  in: getEvent('order complete', {
    id: 'b1a2b3c4d5e60106',
    timestamp: 1700000113000,
    user: { email: 'user@example.com' },
    data: { id: 'ord-123', value: 99.5, total: 105 },
  }),
  settings: { eventNamePrefix },
  mapping: {
    data: { map: { order_id: 'data.id', revenue: 'data.value' } },
    settings: {
      eventName: 'purchase_completed',
      properties: { map: { revenue: 'data.total' } },
    },
  },
  out: [
    [
      'client.events.send.basicApi.send',
      {
        eventName: 'pe12345678_purchase_completed',
        email: 'user@example.com',
        uuid: 'e8fdcf17-8dc6-8417-8790-7676735ff964',
        occurredAt: new Date(1700000113000),
        properties: { order_id: 'ord-123', revenue: '105' },
      },
    ],
  ],
};

/**
 * Event with defaultProperties -- settings.defaultProperties are merged
 * into every event. Per-event properties override defaults.
 */
export const defaultProperties: Flow.StepExample<Partial<Settings>> = {
  title: 'Default properties',
  description:
    'Destination-level settings.defaultProperties are merged into every HubSpot event payload, such as traffic source metadata.',
  in: getEvent('page view', {
    id: 'b1a2b3c4d5e60102',
    timestamp: 1700000102000,
    user: { email: 'user@example.com' },
  }),
  settings: {
    eventNamePrefix,
    defaultProperties: {
      hs_touchpoint_source: 'walkerOS',
      hs_page_content_type: 'STANDARD_PAGE',
    },
  },
  out: [
    [
      'client.events.send.basicApi.send',
      {
        eventName: 'pe12345678_page_view',
        email: 'user@example.com',
        uuid: 'abd34051-48f2-8a6f-a114-4620c408048e',
        occurredAt: new Date(1700000102000),
        properties: {
          hs_touchpoint_source: 'walkerOS',
          hs_page_content_type: 'STANDARD_PAGE',
        },
      },
    ],
  ],
};

/**
 * Destination-level identify -- fires crm.contacts.basicApi.update() on
 * first push when settings.identify mapping resolves. Then fires the event.
 */
export const destinationIdentify: Flow.StepExample<Partial<Settings>> = {
  title: 'Destination identify',
  description:
    'With settings.identify mapping the email and name properties, the destination updates the HubSpot contact by email before sending the behavioral event.',
  in: getEvent('page view', {
    id: 'b1a2b3c4d5e60103',
    timestamp: 1700000103000,
    user: { email: 'user@example.com', firstName: 'Jane', lastName: 'Doe' },
  }),
  settings: {
    eventNamePrefix,
    identify: {
      map: {
        email: 'user.email',
        properties: {
          map: {
            firstname: 'user.firstName',
            lastname: 'user.lastName',
          },
        },
      },
    },
  },
  out: [
    [
      'client.crm.contacts.basicApi.update',
      'user@example.com',
      { properties: { firstname: 'Jane', lastname: 'Doe' } },
      'email',
    ],
    [
      'client.events.send.basicApi.send',
      {
        eventName: 'pe12345678_page_view',
        email: 'user@example.com',
        uuid: '26c84dc7-e230-8e74-b782-353d4f455725',
        occurredAt: new Date(1700000103000),
        properties: {},
      },
    ],
  ],
};

/**
 * Per-event identify with silent -- user login fires contact upsert only,
 * no custom event sent.
 */
export const userLoginIdentify: Flow.StepExample<Partial<Settings>> = {
  title: 'User login identify',
  description:
    'A user login only updates the HubSpot contact by email with profile and lifecycle properties, skipping the event send.',
  in: createEvent({
    name: 'user login',
    timestamp: 1700000104000,
    user: { email: 'login@acme.com', firstName: 'Jane', lastName: 'Doe' },
    data: { lifecycle: 'lead' },
  }),
  settings: { eventNamePrefix },
  mapping: {
    silent: true,
    settings: {
      identify: {
        map: {
          email: 'user.email',
          properties: {
            map: {
              firstname: 'user.firstName',
              lastname: 'user.lastName',
              lifecyclestage: 'data.lifecycle',
            },
          },
        },
      },
    },
  },
  out: [
    [
      'client.crm.contacts.basicApi.update',
      'login@acme.com',
      {
        properties: {
          firstname: 'Jane',
          lastname: 'Doe',
          lifecyclestage: 'lead',
        },
      },
      'email',
    ],
  ],
};

/**
 * objectId association -- HubSpot's own record ID instead of the email, never
 * the site's user id, which could name another contact.
 */
export const objectIdAssociation: Flow.StepExample<Partial<Settings>> = {
  title: 'Object id association',
  description:
    'With settings.objectId set to the HubSpot record ID (hs_object_id) kept on the user, the event is associated via objectId instead of email.',
  in: getEvent('product view', {
    id: 'b1a2b3c4d5e60105',
    timestamp: 1700000105000,
    user: { hsObjectId: '608051' },
  }),
  settings: {
    eventNamePrefix,
    email: undefined,
    objectId: 'user.hsObjectId',
  },
  out: [
    [
      'client.events.send.basicApi.send',
      {
        eventName: 'pe12345678_product_view',
        objectId: '608051',
        uuid: '4447488f-20f0-89ca-bb10-2827ac5bfb34',
        occurredAt: new Date(1700000105000),
        properties: {},
      },
    ],
  ],
};

/**
 * No identity resolved -- neither email nor objectId resolves from the
 * event, so it cannot be associated with a contact: the push fails with
 * missing-input instead of counting as delivered. One per event name above,
 * so every example's event without identity has its declared outcome.
 */
function withoutIdentity(
  name: string,
  timestamp: number,
): Flow.StepExample<Partial<Settings>> {
  return {
    public: false,
    description: `A ${name} event without email or objectId cannot be associated with a HubSpot contact: the push fails with missing-input instead of counting as delivered.`,
    in: { name, timestamp },
    out: [],
    outcome: { status: 'failed', code: 'missing-input', retryable: false },
  };
}

export const noIdentity = withoutIdentity('product view', 1700000106000);
export const noIdentityOrder = withoutIdentity('order complete', 1700000108000);
export const noIdentityPage = withoutIdentity('page view', 1700000109000);
export const noIdentityLogin = withoutIdentity('user login', 1700000110000);

/**
 * Silent rule -- no custom event is sent; without an identify mapping there
 * is no contact upsert either.
 */
export const silentRule: Flow.StepExample<Partial<Settings>> = {
  public: false,
  description:
    'A rule with silent: true sends no HubSpot event; without an identify mapping nothing is called.',
  in: createEvent({
    name: 'page view',
    timestamp: 1700000111000,
    user: { email: 'user@example.com' },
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
    timestamp: 1700000107000,
    user: { email: 'user@example.com' },
  }),
  mapping: { ignore: true },
  out: [],
};

/**
 * The silent identify rule of userLoginIdentify on a login without the email
 * it maps: no contact can be upserted and the rule suppresses the event, so
 * nothing is sent.
 */
export const userLoginWithoutEmail: Flow.StepExample<Partial<Settings>> = {
  public: false,
  description:
    'A silent identify rule whose email finds no data sends nothing: an unmet mapping, not a failure, so the push returns normally.',
  in: {
    name: 'user login',
    entity: 'user',
    action: 'login',
    timestamp: 1700000112000,
    user: { email: 'user@example.com' },
  },
  // The rule reads the contact email from data, which this event lacks.
  mapping: {
    silent: true,
    settings: { identify: { map: { email: 'data.email' } } },
  },
  out: [],
};
