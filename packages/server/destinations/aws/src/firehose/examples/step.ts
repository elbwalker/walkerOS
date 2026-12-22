import type { Flow, WalkerOS } from '@walkeros/core';
import { createEvent, getEvent } from '@walkeros/core';

// Build-time version define: the collector stamps it as source.release.
declare const __VERSION__: string;

/** An event as its JSON: the collector appends the release to source. */
function json(event: WalkerOS.Event): string {
  const release = { [event.source.platform ?? 'default']: __VERSION__ };
  return JSON.stringify({ ...event, source: { ...event.source, release } });
}

/**
 * Firehose step examples. Each `out` is the recorded `send` of a
 * `PutRecordBatchCommand`, its request under `input`. A record is the full
 * event as JSON plus a newline, or the mapped `data` when a data mapping is
 * set (no record when it resolves to nothing), as bytes.
 */

const STREAM = 'walkeros-events';

/**
 * The copy-paste config: the stream, its region, and keys from `$secret`.
 * `init` builds one client from it, offline, with a per-attempt timeout of a
 * quarter of the collector's 10 s race, so the SDK's three attempts end
 * before the collector stops waiting.
 */
export const init: Flow.StepExample = {
  title: 'Initialization',
  description:
    'Init builds one FirehoseClient for the stream region with the credentials from config.credentials and a 2500 ms per-attempt timeout. Nothing is sent until the first event.',
  settings: { streamName: STREAM, region: 'eu-central-1' },
  config: {
    credentials: {
      accessKeyId: '$secret.AWS_ACCESS_KEY_ID',
      secretAccessKey: '$secret.AWS_SECRET_ACCESS_KEY',
    },
  },
  out: [],
};

const pageEvent = getEvent('page view', {
  id: 'ev-1700001000',
  timestamp: 1700001000000,
  data: { id: '/', title: 'Home' },
  source: { type: 'express', platform: 'server' },
});

const orderEvt = getEvent('order complete', {
  id: 'ev-1700001001',
  timestamp: 1700001001000,
  data: { id: 'ORD-400', value: 99.99, currency: 'EUR' },
  source: { type: 'express', platform: 'server' },
});

const signupEvt = createEvent({
  name: 'user signup',
  id: 'ev-1700001002',
  timestamp: 1700001002000,
  data: { plan: 'pro', source: 'landing-page' },
  user: { id: 'usr-789', email: 'new@example.com' },
  source: { type: 'express', platform: 'server' },
});

export const firehoseRecord: Flow.StepExample = {
  title: 'Page view record',
  description:
    'A page view is sent to Firehose as one record: the full event as JSON followed by a newline.',
  in: pageEvent,
  mapping: undefined,
  out: [
    [
      'AWS.FirehoseClient.send',
      {
        PutRecordBatchCommand: {
          input: {
            DeliveryStreamName: STREAM,
            Records: [
              {
                Data: Buffer.from(`${json(pageEvent)}\n`),
              },
            ],
          },
        },
      },
    ],
  ],
};

export const orderEvent: Flow.StepExample = {
  title: 'Order record',
  description:
    'An order complete event is serialized and delivered to Firehose as one newline-terminated record.',
  in: orderEvt,
  mapping: undefined,
  out: [
    [
      'AWS.FirehoseClient.send',
      {
        PutRecordBatchCommand: {
          input: {
            DeliveryStreamName: STREAM,
            Records: [
              {
                Data: Buffer.from(`${json(orderEvt)}\n`),
              },
            ],
          },
        },
      },
    ],
  ],
};

export const userSignupEvent: Flow.StepExample = {
  title: 'User signup record',
  description:
    'A user signup event including user fields is streamed to Firehose as a JSON record.',
  in: signupEvt,
  mapping: undefined,
  out: [
    [
      'AWS.FirehoseClient.send',
      {
        PutRecordBatchCommand: {
          input: {
            DeliveryStreamName: STREAM,
            Records: [
              {
                Data: Buffer.from(`${json(signupEvt)}\n`),
              },
            ],
          },
        },
      },
    ],
  ],
};

export const mappedRecord: Flow.StepExample = {
  title: 'Mapped record',
  description:
    'A mapping that produces an object sends that object as the record instead of the full event. Keep the event id in it for deduplication.',
  in: orderEvt,
  mapping: {
    data: {
      map: {
        id: 'id',
        name: 'name',
        order_id: 'data.id',
        total: 'data.value',
      },
    },
  },
  out: [
    [
      'AWS.FirehoseClient.send',
      {
        PutRecordBatchCommand: {
          input: {
            DeliveryStreamName: STREAM,
            Records: [
              {
                Data: Buffer.from(
                  '{"id":"ev-1700001001","name":"order complete","order_id":"ORD-400","total":99.99}\n',
                ),
              },
            ],
          },
        },
      },
    ],
  ],
};

/** A silent rule sends no record to Firehose. */
export const silentRule: Flow.StepExample = {
  public: false,
  description: 'A rule with silent: true sends no record to Firehose.',
  in: pageEvent,
  mapping: { silent: true },
  out: [],
};

/** A data mapping that resolves to nothing writes nothing, never the whole event. */
export const consentGatedDataDenied: Flow.StepExample = {
  public: false,
  description:
    'A data mapping that resolves to nothing writes nothing: its only value waits for marketing consent.',
  in: getEvent('product view', {
    consent: { functional: true },
    user: { email: 'person@example.com' },
  }),
  mapping: {
    data: {
      map: { email: { key: 'user.email', consent: { marketing: true } } },
    },
  },
  out: [],
};
