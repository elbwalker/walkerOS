import type { Flow } from '@walkeros/core';
import type { Destination, Settings } from '../types';
import { getEvent } from '@walkeros/core';

/**
 * Google Data Manager step examples.
 *
 * At push time, the destination calls
 * `env.sendServer(url, body, { headers, timeout })` where:
 *   - `url` is `${settings.url}/events:ingest` (default
 *     `https://datamanager.googleapis.com/v1`)
 *   - `body` is the JSON-stringified `{ events: [dataManagerEvent], destinations }` payload
 *   - `headers` are the ones `env.authClient.getRequestHeaders()` returns,
 *     as a plain object (`sendServer` posts and adds the JSON content type)
 *   - `timeout` is the destination's `config.timeout`, or the collector's
 *     default of 10000 ms
 *
 * The example env's auth client answers a fixed token, so the captured
 * header is stable (`authorization: 'Bearer ya29.c.test_token'`).
 *
 * Event fields are emitted in the order the destination constructs them
 * (insertion order matters for `JSON.stringify` string equality):
 *   eventTimestamp, transactionId?, clientId?, userId?, userData?,
 *   adIdentifiers?, conversionValue?, currency?, cartData?, eventName?,
 *   appInstanceId?, additionalEventParameters?, userProperties?,
 *   eventLocation?, eventDeviceInfo?, a mapped eventSource?, consent?,
 *   [eventSource is appended last by push.ts when not mapped].
 *
 * Emails are normalized (whitespace removed, lowercase; gmail.com and
 * googlemail.com addresses drop their dots and their +alias) and hashed
 * with SHA-256. A key listed in doNotHash is sent as given.
 */
const ENDPOINT = 'https://datamanager.googleapis.com/v1/events:ingest';
const DESTINATIONS = [
  {
    operatingAccount: {
      accountId: '1234567890',
      accountType: 'GOOGLE_ADS',
    },
    productDestinationId: '987654321',
  },
];
const GA4_DESTINATION: Destination = {
  operatingAccount: {
    accountId: '123456789',
    accountType: 'GOOGLE_ANALYTICS_PROPERTY',
  },
  productDestinationId: 'G-ABC123',
};
const SEND_OPTIONS = {
  headers: { authorization: 'Bearer ya29.c.test_token' },
  timeout: 10000,
};

/** The request the purchase example sends. */
const PURCHASE_REQUEST = {
  events: [
    {
      eventTimestamp: '2023-11-14T22:28:20.000Z',
      transactionId: 'ORD-600',
      userId: 'user-abc',
      userData: {
        userIdentifiers: [
          {
            // sha256('buyer@example.com')
            emailAddress:
              '6a6c26195c3682faa816966af789717c3bfa834eee6c599d667d2b3429c27cfd',
          },
        ],
      },
      conversionValue: 149.99,
      currency: 'EUR',
      eventName: 'purchase',
      consent: {
        adUserData: 'CONSENT_GRANTED',
        adPersonalization: 'CONSENT_GRANTED',
      },
      eventSource: 'WEB',
    },
  ],
  destinations: DESTINATIONS,
  encoding: 'HEX',
};

export const purchase: Flow.StepExample = {
  title: 'Purchase',
  description:
    'A completed order is posted to Google Data Manager as a purchase conversion with hashed user identifiers.',
  in: getEvent('order complete', {
    id: 'ev-1700000900000',
    timestamp: 1700000900000,
    data: { id: 'ORD-600', value: 149.99, currency: 'EUR' },
    consent: { marketing: true },
    user: { id: 'user-abc', email: 'buyer@example.com' },
    source: { type: 'express', platform: 'server' },
  }),
  mapping: {
    name: 'purchase',
    data: {
      map: {
        transactionId: 'data.id',
        conversionValue: 'data.value',
        currency: { key: 'data.currency', value: 'USD' },
        eventName: { value: 'purchase' },
        userId: 'user.id',
        email: 'user.email',
      },
    },
  },
  out: [
    ['sendServer', ENDPOINT, JSON.stringify(PURCHASE_REQUEST), SEND_OPTIONS],
  ],
};

export const lead: Flow.StepExample = {
  title: 'Lead',
  description:
    'A demo lead submit is sent to Data Manager as a generate_lead conversion with a hashed email.',
  in: getEvent('lead submit', {
    id: 'ev-1700000901000',
    timestamp: 1700000901000,
    data: { type: 'demo' },
    consent: { marketing: true },
    user: { email: 'prospect@example.com' },
    source: { type: 'express', platform: 'server' },
  }),
  mapping: {
    name: 'generate_lead',
    data: {
      map: {
        transactionId: 'id',
        eventName: { value: 'generate_lead' },
        conversionValue: { value: 10 },
        currency: { value: 'USD' },
        email: 'user.email',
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
            eventTimestamp: '2023-11-14T22:28:21.000Z',
            transactionId: 'ev-1700000901000',
            userData: {
              userIdentifiers: [
                {
                  // sha256('prospect@example.com')
                  emailAddress:
                    '395ec5f334be0ab5b28568a1e7f6ed5ea80e443fb1ce3d803340586a3df46642',
                },
              ],
            },
            conversionValue: 10,
            currency: 'USD',
            eventName: 'generate_lead',
            consent: {
              adUserData: 'CONSENT_GRANTED',
              adPersonalization: 'CONSENT_GRANTED',
            },
            eventSource: 'WEB',
          },
        ],
        destinations: DESTINATIONS,
        encoding: 'HEX',
      }),
      SEND_OPTIONS,
    ],
  ],
};

export const leadWithHashedEmail: Flow.StepExample<Partial<Settings>> = {
  public: false,
  description:
    'An email the flow hashed upstream is sent as given when doNotHash lists email, the same request as for the raw address.',
  settings: { doNotHash: ['email'] },
  in: getEvent('lead submit', {
    id: 'ev-1700000902000',
    timestamp: 1700000902000,
    data: { type: 'demo' },
    consent: { marketing: true },
    // sha256('prospect@example.com')
    user: {
      email: '395ec5f334be0ab5b28568a1e7f6ed5ea80e443fb1ce3d803340586a3df46642',
    },
    source: { type: 'express', platform: 'server' },
  }),
  mapping: lead.mapping,
  out: [
    [
      'sendServer',
      ENDPOINT,
      JSON.stringify({
        events: [
          {
            eventTimestamp: '2023-11-14T22:28:22.000Z',
            transactionId: 'ev-1700000902000',
            userData: {
              userIdentifiers: [
                {
                  emailAddress:
                    '395ec5f334be0ab5b28568a1e7f6ed5ea80e443fb1ce3d803340586a3df46642',
                },
              ],
            },
            conversionValue: 10,
            currency: 'USD',
            eventName: 'generate_lead',
            consent: {
              adUserData: 'CONSENT_GRANTED',
              adPersonalization: 'CONSENT_GRANTED',
            },
            eventSource: 'WEB',
          },
        ],
        destinations: DESTINATIONS,
        encoding: 'HEX',
      }),
      SEND_OPTIONS,
    ],
  ],
};

export const ga4PageView: Flow.StepExample<Partial<Settings>> = {
  title: 'Page view as a GA4 event',
  description:
    'A page view goes to the Google Analytics property with its session, page location, referrer and screen size.',
  settings: { destinations: [GA4_DESTINATION] },
  in: getEvent('page view', {
    id: 'ev-1700000000000',
    timestamp: 1700000000000,
    consent: { analytics: true, marketing: true },
    user: {
      id: 'user-abc',
      device: 'k3x9q2m4p7r1s8t0',
      session: 's1x2y3z4a5b6c7d8',
      screenSize: '1920x1080',
    },
    source: {
      type: 'express',
      platform: 'server',
      url: 'https://www.example.com/shop?utm_source=news',
      referrer: 'https://www.google.com/',
    },
  }),
  out: [
    [
      'sendServer',
      ENDPOINT,
      JSON.stringify({
        events: [
          {
            eventTimestamp: '2023-11-14T22:13:20.000Z',
            clientId: '669192948.1999348588',
            userId: 'user-abc',
            eventName: 'page_view',
            additionalEventParameters: [
              { parameterName: 'session_id', value: '625562634846502' },
              {
                parameterName: 'page_location',
                value: 'https://www.example.com/shop?utm_source=news',
              },
              {
                parameterName: 'page_referrer',
                value: 'https://www.google.com/',
              },
            ],
            eventDeviceInfo: { screenWidth: 1920, screenHeight: 1080 },
            consent: {
              adUserData: 'CONSENT_GRANTED',
              adPersonalization: 'CONSENT_GRANTED',
            },
            eventSource: 'WEB',
          },
        ],
        destinations: [GA4_DESTINATION],
        encoding: 'HEX',
      }),
      SEND_OPTIONS,
    ],
  ],
};

export const ga4ProductView: Flow.StepExample<Partial<Settings>> = {
  title: 'Product view as a GA4 event',
  description:
    'A product view goes to the Google Analytics property with its session and two mapped event parameters.',
  settings: { destinations: [GA4_DESTINATION] },
  in: getEvent('product view', {
    id: 'ev-1700000001000',
    timestamp: 1700000001000,
    consent: { analytics: true, marketing: true },
    data: { id: 'SKU-1', name: 'Everyday Ruck Snack' },
    user: { device: 'k3x9q2m4p7r1s8t0', session: 's1x2y3z4a5b6c7d8' },
    source: { type: 'express', platform: 'server' },
  }),
  mapping: {
    data: {
      map: { params: { map: { item_id: 'data.id', item_name: 'data.name' } } },
    },
  },
  out: [
    [
      'sendServer',
      ENDPOINT,
      JSON.stringify({
        events: [
          {
            eventTimestamp: '2023-11-14T22:13:21.000Z',
            clientId: '669192948.1999348588',
            eventName: 'product_view',
            additionalEventParameters: [
              { parameterName: 'session_id', value: '625562634846502' },
              { parameterName: 'item_id', value: 'SKU-1' },
              { parameterName: 'item_name', value: 'Everyday Ruck Snack' },
            ],
            consent: {
              adUserData: 'CONSENT_GRANTED',
              adPersonalization: 'CONSENT_GRANTED',
            },
            eventSource: 'WEB',
          },
        ],
        destinations: [GA4_DESTINATION],
        encoding: 'HEX',
      }),
      SEND_OPTIONS,
    ],
  ],
};

/** A silent rule sends nothing to the Data Manager API. */
export const silentRule: Flow.StepExample = {
  public: false,
  description:
    'A rule with silent: true sends no request to the Data Manager API.',
  in: getEvent('page view', { timestamp: 1700000990000 }),
  mapping: { silent: true },
  out: [],
};

/**
 * No transaction id: an order complete event without data has no
 * transactionId, which a Google Ads destination requires, so the push fails
 * with missing-input instead of counting as delivered.
 */
export const orderWithoutTransactionId: Flow.StepExample = {
  public: false,
  description:
    'An order complete event without a transaction id cannot be sent for a Google Ads destination: the push fails with missing-input instead of counting as delivered.',
  in: {
    name: 'order complete',
    entity: 'order',
    action: 'complete',
    timestamp: 1700000991000,
  },
  out: [],
  outcome: { status: 'failed', code: 'missing-input', retryable: false },
};

export const ga4PageViewWithoutClientId: Flow.StepExample<Partial<Settings>> = {
  public: false,
  description:
    'A Google Analytics web event without user.device or a mapped clientId cannot be counted: the push fails with missing-input instead of counting as delivered.',
  settings: { destinations: [GA4_DESTINATION] },
  in: {
    name: 'page view',
    entity: 'page',
    action: 'view',
    timestamp: 1700000992000,
  },
  out: [],
  outcome: { status: 'failed', code: 'missing-input', retryable: false },
};

export const ga4ProductViewWithoutClientId: Flow.StepExample<
  Partial<Settings>
> = {
  public: false,
  description:
    'A Google Analytics web event without user.device or a mapped clientId cannot be counted: the push fails with missing-input instead of counting as delivered.',
  settings: { destinations: [GA4_DESTINATION] },
  in: {
    name: 'product view',
    entity: 'product',
    action: 'view',
    timestamp: 1700000993000,
  },
  out: [],
  outcome: { status: 'failed', code: 'missing-input', retryable: false },
};

/** Google refuses the request: the answer names the reason and the field. */
export const refusedRequest: Flow.StepExample = {
  public: false,
  description:
    "Google refuses the request, for example a customer ID with hyphens: the push fails, is not retried, and the ERROR line names Google's reason and field.",
  in: purchase.in,
  mapping: purchase.mapping,
  respond: {
    status: 400,
    body: {
      error: {
        code: 400,
        message: 'Request contains an invalid argument.',
        status: 'INVALID_ARGUMENT',
        details: [
          {
            '@type': 'type.googleapis.com/google.rpc.BadRequest',
            fieldViolations: [
              {
                field: 'destinations[0].login_account.account_id',
                description: 'String is not a valid number.',
                reason: 'INVALID_NUMBER_FORMAT',
              },
            ],
          },
        ],
      },
    },
  },
  outcome: { status: 'failed', code: 'transport', retryable: false },
};

/** Google's documented 429 for the per-minute project quota. */
export const quotaExhausted: Flow.StepExample = {
  public: false,
  description:
    "Google's per-minute quota for the project is used up: the push fails and may be redelivered; the ERROR line names the quota.",
  in: purchase.in,
  mapping: purchase.mapping,
  respond: {
    status: 429,
    body: {
      error: {
        code: 429,
        status: 'RESOURCE_EXHAUSTED',
        details: [
          {
            '@type': 'type.googleapis.com/google.rpc.ErrorInfo',
            reason: 'RATE_LIMIT_EXCEEDED',
            metadata: {
              quota_limit: 'IngestionMutateRequestsPerMinutePerProject',
            },
          },
        ],
      },
    },
  },
  outcome: { status: 'failed', code: 'transport', retryable: true },
};

/** Google's answer while validateOnly is on: no results, nothing ingested. */
export const testModeAnswer: Flow.StepExample<Partial<Settings>> = {
  public: false,
  title: 'Test mode',
  description:
    'With validateOnly on, the request carries validateOnly: true; Google validates it, ingests nothing and answers without results. The push counts as done.',
  settings: { validateOnly: true },
  in: purchase.in,
  mapping: purchase.mapping,
  respond: { status: 200, body: {} },
  out: [
    [
      'sendServer',
      ENDPOINT,
      JSON.stringify({ ...PURCHASE_REQUEST, validateOnly: true }),
      SEND_OPTIONS,
    ],
  ],
};
