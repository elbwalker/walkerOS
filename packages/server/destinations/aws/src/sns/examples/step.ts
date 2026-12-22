import type { Flow, WalkerOS } from '@walkeros/core';
import { getEvent } from '@walkeros/core';

// Build-time version define: the collector stamps it as source.release.
declare const __VERSION__: string;

/** An event as its JSON: the collector appends the release to source. */
function json(event: WalkerOS.Event): string {
  const release = { [event.source.platform ?? 'default']: __VERSION__ };
  return JSON.stringify({ ...event, source: { ...event.source, release } });
}

/**
 * SNS step examples. Each `out` is the recorded `send` of a `PublishCommand`,
 * its request under `input`.
 *
 * The destination JSON-stringifies the event, or the mapped `data` when a
 * data mapping is set (no message when it resolves to nothing), into the
 * Publish call's Message field. Mapping entries (messageGroupId,
 * messageDeduplicationId, messageAttributes) resolve per event via
 * getMappingValue. On a FIFO topic the deduplication id defaults to the
 * event id.
 */

const TOPIC_ARN = 'arn:aws:sns:eu-central-1:123456789012:walkeros-events';
const FIFO_ARN = 'arn:aws:sns:eu-central-1:123456789012:walkeros-events.fifo';

/**
 * The copy-paste config: the topic ARN, which also names the region, and
 * keys from `$secret`. `init` builds one client from it, offline; nothing is
 * sent until the first event.
 */
export const init: Flow.StepExample = {
  title: 'Initialization',
  description:
    'Init builds one SNSClient in the region of the topic ARN with the credentials from config.credentials and a 2500 ms per-attempt timeout. No topic is created and nothing is sent until the first event.',
  settings: { topicArn: TOPIC_ARN },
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
  user: { id: 'usr-789' },
  source: { type: 'express', platform: 'server' },
});

const productViewEvt = getEvent('product view', {
  id: 'ev-1700001002',
  timestamp: 1700001002000,
  data: { id: 'SKU-1', price: 25, currency: 'EUR', tenant_id: 'acme' },
  source: { type: 'express', platform: 'server' },
});

export const pageView: Flow.StepExample = {
  title: 'Page view publish',
  description:
    'A page view event is JSON-stringified and published as the Message of an SNS Publish call.',
  in: pageEvent,
  mapping: undefined,
  out: [
    [
      'AWS.SNSClient.send',
      {
        PublishCommand: {
          input: {
            TopicArn: TOPIC_ARN,
            Message: json(pageEvent),
          },
        },
      },
    ],
  ],
};

export const orderEvent: Flow.StepExample = {
  title: 'Order publish with FIFO group (path-resolved)',
  description:
    'An order complete event is published to a FIFO topic with a messageGroupId resolved from the event via the mapping path "user.id". The deduplication id defaults to the event id.',
  in: orderEvt,
  settings: { topicArn: FIFO_ARN },
  mapping: { settings: { messageGroupId: 'user.id' } },
  out: [
    [
      'AWS.SNSClient.send',
      {
        PublishCommand: {
          input: {
            TopicArn: FIFO_ARN,
            Message: json(orderEvt),
            MessageGroupId: 'usr-789',
            MessageDeduplicationId: 'ev-1700001001',
          },
        },
      },
    ],
  ],
};

export const attributedPublish: Flow.StepExample = {
  title: 'Publish with per-event message attributes',
  description:
    'Each entry of `messageAttributes` resolves per event. A string, a number or a list becomes a String, Number or String.Array attribute; the SDK shape (`{ DataType, StringValue }`) goes as written.',
  in: productViewEvt,
  mapping: {
    settings: {
      messageAttributes: {
        schema_version: { value: { DataType: 'String', StringValue: 'v4' } },
        tenant: 'data.tenant_id',
        price: 'data.price',
      },
    },
  },
  out: [
    [
      'AWS.SNSClient.send',
      {
        PublishCommand: {
          input: {
            TopicArn: TOPIC_ARN,
            Message: json(productViewEvt),
            MessageAttributes: {
              schema_version: { DataType: 'String', StringValue: 'v4' },
              tenant: { DataType: 'String', StringValue: 'acme' },
              price: { DataType: 'Number', StringValue: '25' },
            },
          },
        },
      },
    ],
  ],
};

export const mappedMessage: Flow.StepExample = {
  title: 'Mapped message',
  description:
    'A mapping that produces an object publishes that object as the Message instead of the full event. Keep the event id in it for deduplication.',
  in: orderEvt,
  mapping: {
    data: {
      map: { id: 'id', name: 'name', order_id: 'data.id', total: 'data.value' },
    },
  },
  out: [
    [
      'AWS.SNSClient.send',
      {
        PublishCommand: {
          input: {
            TopicArn: TOPIC_ARN,
            Message: JSON.stringify({
              id: 'ev-1700001001',
              name: 'order complete',
              order_id: 'ORD-400',
              total: 99.99,
            }),
          },
        },
      },
    ],
  ],
};

/** A silent rule publishes no message to SNS. */
export const silentRule: Flow.StepExample = {
  public: false,
  description: 'A rule with silent: true publishes no message to SNS.',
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
