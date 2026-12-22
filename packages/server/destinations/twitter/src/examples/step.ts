import type { Flow } from '@walkeros/core';
import { getEvent } from '@walkeros/core';

/**
 * X (Twitter) Conversions API step examples.
 *
 * At push time, the destination calls
 * `env.sendServer(url, body, { headers })` where:
 *   - `url` is `${settings.url}${apiVersion}/measurement/conversions/${pixelId}`
 *   - `body` is the JSON-stringified `{ conversions: [conversion] }` payload
 *   - `headers` is `{ Authorization: '<OAuth-1.0a>', 'Content-Type': 'application/json' }`
 *
 * The test fixture pins `pixelId = 'o8z6j'`, `eventId = 'tw-o8z6j-o8z21'`,
 * and the example env the OAuth nonce and time, so the header is the signature
 * of the minimal example's credentials.
 *
 * Body fields are emitted in the order the destination constructs them
 * (insertion order matters for `JSON.stringify` string equality):
 *   conversion_time, event_id, identifiers, conversion_id, then the mapped
 *   fields, such as value (string) and price_currency.
 *
 * Emails are normalized (trim + lowercase) and hashed with SHA-256.
 */
const ENDPOINT = 'https://ads-api.x.com/12/measurement/conversions/o8z6j';
const HEADERS = {
  headers: {
    Authorization:
      'OAuth oauth_consumer_key="consumer-key", oauth_nonce="n0nc3", oauth_signature="yrzW6vddOv8O23ElBHLybCTEoNI%3D", oauth_signature_method="HMAC-SHA1", oauth_timestamp="1700000900", oauth_token="access-token", oauth_version="1.0"',
    'Content-Type': 'application/json',
  },
};

export const purchase: Flow.StepExample = {
  title: 'Purchase',
  description:
    'A completed order is sent to the X (Twitter) Conversions API with conversion value, currency and the hashed email.',
  in: getEvent('order complete', {
    id: 'ev-1700000900000',
    timestamp: 1700000900000,
    data: { value: 249.99, currency: 'EUR' },
    user: { email: 'jane@example.com' },
    source: { type: 'express', platform: 'server' },
  }),
  mapping: {
    settings: {
      value: 'data.value',
      currency: 'data.currency',
    },
  },
  out: [
    [
      'sendServer',
      ENDPOINT,
      JSON.stringify({
        conversions: [
          {
            conversion_time: '2023-11-14T22:28:20.000Z',
            event_id: 'tw-o8z6j-o8z21',
            identifiers: [
              {
                hashed_email:
                  '8c87b489ce35cf2e2f39f80e282cb2e804932a56a213983eeeb428407d43b52d',
              },
            ],
            conversion_id: 'ev-1700000900000',
            value: '249.99',
            price_currency: 'EUR',
          },
        ],
      }),
      HEADERS,
    ],
  ],
};

export const lead: Flow.StepExample = {
  title: 'Lead',
  description:
    'A form submission is sent to X as a conversion with the SHA-256 hashed email as the identifier.',
  in: getEvent('form submit', {
    id: 'ev-1700000901000',
    timestamp: 1700000901000,
    user: { email: 'user@example.com' },
    source: { type: 'express', platform: 'server' },
  }),
  mapping: {},
  out: [
    [
      'sendServer',
      ENDPOINT,
      JSON.stringify({
        conversions: [
          {
            conversion_time: '2023-11-14T22:28:21.000Z',
            event_id: 'tw-o8z6j-o8z21',
            identifiers: [
              {
                hashed_email:
                  'b4c9a289323b21a01c3e940f150eb9b8c542587f1abfd8f0e1cc1ffc5e475514',
              },
            ],
            conversion_id: 'ev-1700000901000',
          },
        ],
      }),
      HEADERS,
    ],
  ],
};

export const purchaseWithTwclid: Flow.StepExample = {
  title: 'Purchase with twclid',
  description:
    'A purchase is sent to X with both the hashed email and the twclid click id for ads attribution.',
  in: getEvent('order complete', {
    id: 'ev-1700000902000',
    timestamp: 1700000902000,
    data: { value: 89.99, currency: 'USD' },
    user: { email: 'buyer@co.com' },
    context: { twclid: ['23opevjt88psuo13lu8d020qkn', 0] },
    source: { type: 'express', platform: 'server' },
  }),
  mapping: {
    settings: {
      value: 'data.value',
    },
    data: {
      map: {
        user_data: {
          map: {
            twclid: 'context.twclid',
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
        conversions: [
          {
            conversion_time: '2023-11-14T22:28:22.000Z',
            event_id: 'tw-o8z6j-o8z21',
            identifiers: [
              {
                hashed_email:
                  '484c39bfb51212665d9673805c112b5ba04cbf0460b6d3f00bcdc18b92afed66',
              },
              { twclid: '23opevjt88psuo13lu8d020qkn' },
            ],
            conversion_id: 'ev-1700000902000',
            value: '89.99',
          },
        ],
      }),
      HEADERS,
    ],
  ],
};

/** A silent rule sends nothing to X. */
export const silentRule: Flow.StepExample = {
  public: false,
  description: 'A rule with silent: true sends no request to X.',
  in: getEvent('page view', { timestamp: 1700000990000 }),
  mapping: { silent: true },
  out: [],
};

/** X takes no event name, so an event no rule maps is not sent. */
export const unmappedEvent: Flow.StepExample = {
  public: false,
  description:
    'An event no mapping rule matches is not sent, since X would count it as the default conversion.',
  in: getEvent('page view', {
    timestamp: 1700000993000,
    user: { email: 'user@example.com' },
  }),
  out: [],
};

/** X's documented answer, with no conversion processed. */
export const notProcessed: Flow.StepExample = {
  public: false,
  title: 'Not processed under a 200',
  description:
    "X answers 200 with conversions_processed 0: the push fails with transport, is not retried, and X's answer stays on the error.",
  in: purchase.in,
  mapping: purchase.mapping,
  respond: {
    status: 200,
    body: {
      request: { params: { account_id: '18ce552mlaq' } },
      data: {
        conversions_processed: 0,
        debug_id: 'ff02e052-36e4-47d6-bdf0-6d8986446562',
      },
    },
  },
  out: purchase.out,
  outcome: { status: 'failed', code: 'transport', retryable: false },
};

/**
 * No user identifier -- X cannot match the event to a person, so the push
 * fails with missing-input instead of counting as delivered. One per event
 * name above, so every example's event without identifiers has its declared
 * outcome.
 */
function withoutIdentifier(
  name: string,
  timestamp: number,
  mapping: Flow.StepExample['mapping'],
): Flow.StepExample {
  const [entity, action] = name.split(' ');
  return {
    public: false,
    description: `A ${name} event without a user identifier cannot be sent to X: the push fails with missing-input instead of counting as delivered.`,
    in: { name, entity, action, timestamp },
    mapping,
    out: [],
    outcome: { status: 'failed', code: 'missing-input', retryable: false },
  };
}

export const noIdentifierOrder = withoutIdentifier(
  'order complete',
  1700000991000,
  purchase.mapping,
);
export const noIdentifierForm = withoutIdentifier(
  'form submit',
  1700000992000,
  lead.mapping,
);
