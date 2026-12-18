import type { Flow } from '@walkeros/core';
import { createEvent, getEvent } from '@walkeros/core';
import type { Settings } from '../types';

/**
 * mParticle Events API step examples.
 *
 * At push time, the destination calls
 * `env.sendServer(endpoint, JSON.stringify(batch), options)` where
 *   endpoint = `buildEndpoint(pod)`  (default pod `us1` → `https://s2s.mparticle.com/v2/events`)
 *   batch    = the mParticle v2 batch envelope
 *
 * Test fixture pins `apiKey = 'key'`, `apiSecret = 'secret'`, pod `us1`, so
 * every call targets that endpoint with `Authorization: Basic a2V5OnNlY3JldA==`.
 *
 * The batch keys appear in the order the destination constructs them:
 *   1. events (always a single-element array)
 *   2. environment ('production' by default)
 *   3. user_identities (only when resolved)
 *   4. user_attributes (only when resolved)
 *   5. mp_deviceid (`user.device` as a UUID by default)
 *   6. ip (only when mapped)
 *   7. source_request_id (falls back to `event.id`)
 *   8. context (unused here)
 *
 * `options` carries Authorization + Content-Type headers.
 */
const ENDPOINT = 'https://s2s.mparticle.com/v2/events';
const OPTIONS = {
  headers: {
    // Basic base64('key:secret')
    Authorization: 'Basic a2V5OnNlY3JldA==',
    'Content-Type': 'application/json',
  },
};

/**
 * Default custom_event - a walkerOS event with no `eventType` mapping.
 * mParticle wraps it as a `custom_event` with the default `other` category.
 * user_identities are resolved at the batch level from
 * `settings.userIdentities`.
 */
export const customEvent: Flow.StepExample = {
  title: 'Custom event',
  description:
    'A walker event is sent to mParticle as a custom_event; with settings.userIdentities mapping customer_id to user.id, the batch carries the user id.',
  in: getEvent('product view', {
    id: 'ev-1700000100000',
    timestamp: 1700000100000,
    data: { id: 'SKU-A1', name: 'Shoe', price: 129.99, currency: 'EUR' },
    user: { id: 'user-123' },
    source: { type: 'express', platform: 'server' },
  }),
  mapping: undefined,
  out: [
    [
      'sendServer',
      ENDPOINT,
      JSON.stringify({
        events: [
          {
            event_type: 'custom_event',
            data: {
              event_name: 'product view',
              custom_event_type: 'other',
              timestamp_unixtime_ms: 1700000100000,
              source_message_id: 'ev-1700000100000',
            },
          },
        ],
        environment: 'production',
        user_identities: {
          customer_id: 'user-123',
        },
        source_request_id: 'ev-1700000100000',
      }),
      OPTIONS,
    ],
  ],
};

/**
 * screen_view event - mapping.settings.eventType switches the mParticle
 * event shape; screenName maps the `screen_name`.
 */
export const screenView: Flow.StepExample = {
  title: 'Screen view',
  description:
    'A page view is mapped to an mParticle screen_view event with the page title as the screen name. The user identities come from settings.userIdentities (customer_id: user.id).',
  in: getEvent('page view', {
    id: 'ev-1700000200000',
    timestamp: 1700000200000,
    data: { id: '/checkout', title: 'Checkout' },
    user: { id: 'user-123' },
    source: { type: 'express', platform: 'server' },
  }),
  mapping: {
    settings: { eventType: 'screen_view', screenName: 'data.title' },
  },
  out: [
    [
      'sendServer',
      ENDPOINT,
      JSON.stringify({
        events: [
          {
            event_type: 'screen_view',
            data: {
              screen_name: 'Checkout',
              timestamp_unixtime_ms: 1700000200000,
              source_message_id: 'ev-1700000200000',
            },
          },
        ],
        environment: 'production',
        user_identities: {
          customer_id: 'user-123',
        },
        source_request_id: 'ev-1700000200000',
      }),
      OPTIONS,
    ],
  ],
};

/**
 * commerce_event - mapping.settings.eventType: 'commerce_event' plus a
 * `commerce` mapping resolves a ProductAction block. Products, currency,
 * and transaction metadata are all driven by the commerce mapping value.
 */
export const commercePurchase: Flow.StepExample = {
  title: 'Commerce purchase',
  description:
    'A completed order becomes an mParticle commerce_event with a purchase product_action block. The user identities come from settings.userIdentities (customer_id: user.id).',
  in: getEvent('order complete', {
    id: 'ev-1700000300000',
    timestamp: 1700000300000,
    data: { id: 'ORD-300', value: 249.99, currency: 'EUR' },
    user: { id: 'user-123' },
    source: { type: 'express', platform: 'server' },
  }),
  mapping: {
    settings: {
      eventType: 'commerce_event',
      commerce: {
        map: {
          currency_code: 'data.currency',
          product_action: {
            map: {
              action: { value: 'purchase' },
              transaction_id: 'data.id',
              total_amount: 'data.value',
            },
          },
        },
      },
    },
  },
  out: [
    [
      'sendServer',
      ENDPOINT,
      JSON.stringify({
        events: [
          {
            event_type: 'commerce_event',
            data: {
              currency_code: 'EUR',
              product_action: {
                action: 'purchase',
                transaction_id: 'ORD-300',
                total_amount: 249.99,
              },
              timestamp_unixtime_ms: 1700000300000,
              source_message_id: 'ev-1700000300000',
            },
          },
        ],
        environment: 'production',
        user_identities: {
          customer_id: 'user-123',
        },
        source_request_id: 'ev-1700000300000',
      }),
      OPTIONS,
    ],
  ],
};

/**
 * Identity + attributes - verifies `user_identities` and `user_attributes`
 * come from the batch-level settings mappings, not the event payload.
 */
export const identityAndAttributes: Flow.StepExample<Partial<Settings>> = {
  title: 'User identities',
  description:
    'A form submission sends a custom_event whose batch carries user_identities resolved from settings.userIdentities (customer_id: user.id, email: user.email). The email is personal data; mParticle takes it in clear as its email identity.',
  settings: { userIdentities: { customer_id: 'user.id', email: 'user.email' } },
  in: createEvent({
    name: 'form submit',
    id: 'ev-1700000400000',
    timestamp: 1700000400000,
    data: { id: 'newsletter-form', name: 'newsletter' },
    user: {
      id: 'user-123',
      email: 'user@example.com',
    },
    source: { type: 'express', platform: 'server' },
  }),
  mapping: undefined,
  out: [
    [
      'sendServer',
      ENDPOINT,
      JSON.stringify({
        events: [
          {
            event_type: 'custom_event',
            data: {
              event_name: 'form submit',
              custom_event_type: 'other',
              timestamp_unixtime_ms: 1700000400000,
              source_message_id: 'ev-1700000400000',
            },
          },
        ],
        environment: 'production',
        user_identities: {
          customer_id: 'user-123',
          email: 'user@example.com',
        },
        source_request_id: 'ev-1700000400000',
      }),
      OPTIONS,
    ],
  ],
};

/**
 * An anonymous visitor: no user.id, so no user_identities; mp_deviceid is
 * user.device as a UUID (the first 32 hex of its sha256).
 */
export const anonymousVisitor: Flow.StepExample = {
  title: 'Anonymous visitor',
  description:
    'A visitor without user.id sends no user_identities; the batch carries mp_deviceid, the device id as a UUID, so the visitor keeps one profile until login.',
  in: getEvent('product view', {
    id: 'ev-1700000500000',
    timestamp: 1700000500000,
    data: { id: 'SKU-A1', name: 'Shoe', price: 129.99, currency: 'EUR' },
    user: { device: 'c00k13', session: 's3ss10n' },
    source: { type: 'express', platform: 'server' },
  }),
  mapping: undefined,
  out: [
    [
      'sendServer',
      ENDPOINT,
      JSON.stringify({
        events: [
          {
            event_type: 'custom_event',
            data: {
              event_name: 'product view',
              custom_event_type: 'other',
              timestamp_unixtime_ms: 1700000500000,
              source_message_id: 'ev-1700000500000',
            },
          },
        ],
        environment: 'production',
        mp_deviceid: 'cc8e2711-8413-234d-4297-ed00a0271136',
        source_request_id: 'ev-1700000500000',
      }),
      OPTIONS,
    ],
  ],
};

/** A silent rule sends nothing to mParticle. */
export const silentRule: Flow.StepExample = {
  public: false,
  description: 'A rule with silent: true sends no request to mParticle.',
  in: getEvent('page view', { timestamp: 1700000990000 }),
  mapping: { silent: true },
  out: [],
};

/** mParticle's answer while environment is development: kept as DEV data. */
export const testModeAnswer: Flow.StepExample<Partial<Settings>> = {
  public: false,
  title: 'Test mode',
  description:
    'With environment development, the batch carries it; mParticle answers 202 Accepted as for production data and records the events as development data, shown in Live Stream. The push counts as done.',
  settings: { environment: 'development' },
  in: customEvent.in,
  mapping: customEvent.mapping,
  respond: { status: 202 },
  out: [
    [
      'sendServer',
      ENDPOINT,
      JSON.stringify({
        events: [
          {
            event_type: 'custom_event',
            data: {
              event_name: 'product view',
              custom_event_type: 'other',
              timestamp_unixtime_ms: 1700000100000,
              source_message_id: 'ev-1700000100000',
            },
          },
        ],
        environment: 'development',
        user_identities: { customer_id: 'user-123' },
        source_request_id: 'ev-1700000100000',
      }),
      OPTIONS,
    ],
  ],
};
