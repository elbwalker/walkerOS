import type { Flow } from '@walkeros/core';
import type { Settings } from '../types';
import { getEvent } from '@walkeros/core';

/**
 * GA4 Measurement Protocol step examples.
 *
 * At push time, the destination calls
 * `env.sendServer(ENDPOINT, JSON.stringify(body), options)`, ENDPOINT being
 * the default region `eu`, with
 * `body = { client_id, user_id?, timestamp_micros, consent?, events: [{ name, params }] }`
 * in that key order. `timestamp_micros` is always sent.
 *
 * The test fixture pins `measurementId = 'G-TEST123'` and
 * `apiSecret = 's3cr3t'`. Without a mapped value, `client_id` and the
 * `session_id` parameter come from the event's `user.device` and
 * `user.session`, and `user_id` from `user.id`.
 */
const ENDPOINT =
  'https://region1.google-analytics.com/mp/collect?measurement_id=G-TEST123&api_secret=s3cr3t';
const OPTIONS = { headers: { 'Content-Type': 'application/json' } };
const DENIED = { ad_user_data: 'DENIED', ad_personalization: 'DENIED' };
const GRANTED = { ad_user_data: 'GRANTED', ad_personalization: 'GRANTED' };

export const purchase: Flow.StepExample = {
  title: 'Purchase',
  description:
    'A completed order is sent as a purchase with value, currency and transaction id; marketing consent grants the ad signals.',
  in: getEvent('order complete', {
    id: 'ev-1700000900',
    timestamp: 1700000900000,
    data: { id: 'ORD-300', value: 249.99, currency: 'EUR' },
    consent: { marketing: true },
  }),
  mapping: {
    name: 'purchase',
    data: {
      map: {
        params: {
          map: {
            value: 'data.value',
            currency: 'data.currency',
            transaction_id: 'data.id',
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
        client_id: '1284384531.68363087',
        user_id: 'us3r',
        timestamp_micros: 1700000900000000,
        consent: GRANTED,
        events: [
          {
            name: 'purchase',
            params: {
              value: 249.99,
              currency: 'EUR',
              transaction_id: 'ORD-300',
              session_id: 2559037869878718,
            },
          },
        ],
      }),
      OPTIONS,
    ],
  ],
};

export const generateLead: Flow.StepExample = {
  title: 'Lead with user id',
  description:
    'A demo lead submit is sent as generate_lead with the signed-in user id and the client id from the visitor device.',
  in: getEvent('lead submit', {
    id: 'ev-1700000901',
    timestamp: 1700000901000,
    data: { type: 'demo', source: 'Trade show' },
    user: { id: 'user-42', device: 'c00k13', session: 's3ss10n' },
  }),
  mapping: {
    name: 'generate_lead',
    data: {
      map: {
        user_id: 'user.id',
        params: { map: { lead_source: 'data.source' } },
      },
    },
  },
  out: [
    [
      'sendServer',
      ENDPOINT,
      JSON.stringify({
        client_id: '1284384531.68363087',
        user_id: 'user-42',
        timestamp_micros: 1700000901000000,
        consent: DENIED,
        events: [
          {
            name: 'generate_lead',
            params: {
              lead_source: 'Trade show',
              session_id: 2559037869878718,
            },
          },
        ],
      }),
      OPTIONS,
    ],
  ],
};

export const orderWithoutClientId: Flow.StepExample = {
  public: false,
  description:
    'An event without user.device or a mapped client_id cannot count in GA4: the push fails with missing-input instead of counting as delivered.',
  in: {
    name: 'order complete',
    entity: 'order',
    action: 'complete',
    timestamp: 1700000902000,
  },
  out: [],
  outcome: { status: 'failed', code: 'missing-input', retryable: false },
};

export const leadWithoutClientId: Flow.StepExample = {
  public: false,
  description:
    'A lead submit without user.device or a mapped client_id fails the same way: missing-input, nothing sent.',
  in: {
    name: 'lead submit',
    entity: 'lead',
    action: 'submit',
    timestamp: 1700000903000,
  },
  out: [],
  outcome: { status: 'failed', code: 'missing-input', retryable: false },
};

export const customComo: Flow.StepExample<Partial<Settings>> = {
  title: 'Purchase with a custom consent map',
  description:
    'A site whose advertising key is ads maps it to both ad signals with como; the purchase goes out with both granted.',
  settings: { como: { ads: ['ad_user_data', 'ad_personalization'] } },
  in: getEvent('order complete', {
    id: 'ev-1700000904',
    timestamp: 1700000904000,
    data: { id: 'ORD-301', value: 19.9, currency: 'EUR' },
    consent: { ads: true },
  }),
  mapping: {
    name: 'purchase',
    data: {
      map: {
        params: {
          map: {
            value: 'data.value',
            currency: 'data.currency',
            transaction_id: 'data.id',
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
        client_id: '1284384531.68363087',
        user_id: 'us3r',
        timestamp_micros: 1700000904000000,
        consent: GRANTED,
        events: [
          {
            name: 'purchase',
            params: {
              value: 19.9,
              currency: 'EUR',
              transaction_id: 'ORD-301',
              session_id: 2559037869878718,
            },
          },
        ],
      }),
      OPTIONS,
    ],
  ],
};

export const withoutConsent: Flow.StepExample = {
  title: 'Purchase without marketing consent',
  description:
    'An event without marketing consent sends both ad signals as DENIED.',
  in: getEvent('order complete', {
    id: 'ev-1700000905',
    timestamp: 1700000905000,
    data: { id: 'ORD-302', value: 9.5, currency: 'EUR' },
    consent: { analytics: true },
  }),
  mapping: {
    name: 'purchase',
    data: {
      map: {
        params: {
          map: {
            value: 'data.value',
            currency: 'data.currency',
            transaction_id: 'data.id',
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
        client_id: '1284384531.68363087',
        user_id: 'us3r',
        timestamp_micros: 1700000905000000,
        consent: DENIED,
        events: [
          {
            name: 'purchase',
            params: {
              value: 9.5,
              currency: 'EUR',
              transaction_id: 'ORD-302',
              session_id: 2559037869878718,
            },
          },
        ],
      }),
      OPTIONS,
    ],
  ],
};

export const validationRefused: Flow.StepExample<Partial<Settings>> = {
  public: false,
  description:
    "Google's validation server refuses the event: the push fails with validation, is not retried, and the ERROR line names the code and the field path.",
  settings: { validateOnly: true },
  in: getEvent('order complete', {
    id: 'ev-1700000900',
    timestamp: 1700000900000,
    data: { id: 'ORD-300', value: 249.99, currency: 'EUR' },
    consent: { marketing: true },
  }),
  mapping: {
    name: 'purchase',
    data: {
      map: {
        params: {
          map: {
            value: 'data.value',
            currency: 'data.currency',
            transaction_id: 'data.id',
          },
        },
      },
    },
  },
  respond: {
    status: 200,
    body: {
      validationMessages: [
        {
          fieldPath: 'events[0].params.currency',
          description: 'x',
          validationCode: 'VALUE_REQUIRED',
        },
      ],
    },
  },
  outcome: { status: 'failed', code: 'validation', retryable: false },
};

/** A silent rule sends nothing to GA4. */
export const silentRule: Flow.StepExample = {
  public: false,
  description: 'A rule with silent: true sends no request to GA4.',
  in: getEvent('page view', { timestamp: 1700000990000 }),
  mapping: { silent: true },
  out: [],
};
