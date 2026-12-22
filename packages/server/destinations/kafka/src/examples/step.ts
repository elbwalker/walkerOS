import type { Flow, WalkerOS } from '@walkeros/core';
import { createEvent, getEvent } from '@walkeros/core';
import type { Settings } from '../types';

// Build-time version define: the collector stamps it as source.release.
declare const __VERSION__: string;

/** An event as its JSON: the collector appends the release to source. */
function json(event: WalkerOS.Event): string {
  const release = { [event.source.platform ?? 'default']: __VERSION__ };
  return JSON.stringify({ ...event, source: { ...event.source, release } });
}

const pageView = getEvent('page view', { timestamp: 1700000100000 });

/**
 * Default event -- full WalkerOS.Event serialized as JSON to the configured
 * topic. Message key defaults to entity_action when no key path is set.
 */
export const defaultEvent: Flow.StepExample<Partial<Settings>> = {
  title: 'Default event',
  description:
    'An event is produced to the configured Kafka topic with the full JSON body and entity_action as the message key.',
  in: pageView,
  out: [
    [
      'Kafka.Kafka.producer.send',
      {
        topic: 'walkeros-events',
        messages: [
          {
            key: 'page_view',
            value: json(pageView),
            headers: { 'content-type': 'application/json' },
            timestamp: '1700000100000',
          },
        ],
        acks: -1,
        compression: 1,
      },
    ],
  ],
};

const orderRenamed = getEvent('order complete', { timestamp: 1700000101000 });

/**
 * Mapped event name -- rule.name renames the event, which also changes the
 * default message key when no key mapping is configured.
 */
export const mappedEventName: Flow.StepExample<Partial<Settings>> = {
  title: 'Renamed event',
  description:
    'A mapping renames the event which also changes the default Kafka message key used for partitioning.',
  in: orderRenamed,
  mapping: {
    name: 'purchase',
  },
  out: [
    [
      'Kafka.Kafka.producer.send',
      {
        topic: 'walkeros-events',
        messages: [
          {
            key: 'purchase',
            value: json({ ...orderRenamed, name: 'purchase' }),
            headers: { 'content-type': 'application/json' },
            timestamp: '1700000101000',
          },
        ],
        acks: -1,
        compression: 1,
      },
    ],
  ],
};

/**
 * Mapped data -- data.map transforms the event payload. Value is the mapped
 * object serialized as JSON.
 */
export const mappedData: Flow.StepExample<Partial<Settings>> = {
  title: 'Mapped payload',
  description:
    'A data mapping transforms the event payload before producing it as the Kafka message value.',
  in: getEvent('order complete', {
    timestamp: 1700000102000,
    data: { id: 'ORD-400', value: 99.99, currency: 'EUR' },
  }),
  mapping: {
    name: 'purchase',
    data: {
      map: {
        order_id: 'data.id',
        revenue: 'data.value',
        currency: 'data.currency',
      },
    },
  },
  out: [
    [
      'Kafka.Kafka.producer.send',
      {
        topic: 'walkeros-events',
        messages: [
          {
            key: 'purchase',
            value: JSON.stringify({
              order_id: 'ORD-400',
              revenue: 99.99,
              currency: 'EUR',
            }),
            headers: { 'content-type': 'application/json' },
            timestamp: '1700000102000',
          },
        ],
        acks: -1,
        compression: 1,
      },
    ],
  ],
};

const signup = createEvent({
  name: 'user signup',
  timestamp: 1700000103000,
  user: { id: 'usr-789' },
  data: { plan: 'pro' },
});

/**
 * Key from user -- settings.kafka.key path resolves the message key from
 * the event (here user.id).
 */
export const keyFromUser: Flow.StepExample<Partial<Settings>> = {
  title: 'Key from user id',
  description:
    'A settings.kafka.key path resolves the message key from the event, here using user.id for per-user partitioning.',
  in: signup,
  settings: {
    kafka: {
      brokers: ['localhost:9092'],
      topic: 'walkeros-events',
      key: 'user.id',
    },
  },
  out: [
    [
      'Kafka.Kafka.producer.send',
      {
        topic: 'walkeros-events',
        messages: [
          {
            key: 'usr-789',
            value: json(signup),
            headers: { 'content-type': 'application/json' },
            timestamp: '1700000103000',
          },
        ],
        acks: -1,
        compression: 1,
      },
    ],
  ],
};

const routedOrder = getEvent('order complete', {
  timestamp: 1700000104000,
  data: { id: 'ORD-500', value: 42 },
});

/**
 * Topic override -- rule.settings.topic routes this rule to a different
 * topic than the destination default.
 */
export const topicOverride: Flow.StepExample<Partial<Settings>> = {
  title: 'Topic override',
  description:
    'A mapping rule overrides the destination topic so specific events are routed to a dedicated stream.',
  in: routedOrder,
  mapping: {
    settings: {
      topic: 'orders-stream',
    },
  },
  out: [
    [
      'Kafka.Kafka.producer.send',
      {
        topic: 'orders-stream',
        messages: [
          {
            key: 'order_complete',
            value: json(routedOrder),
            headers: { 'content-type': 'application/json' },
            timestamp: '1700000104000',
          },
        ],
        acks: -1,
        compression: 1,
      },
    ],
  ],
};

/**
 * Ignored event -- mapping.ignore: true produces no producer.send call.
 */
export const ignoredEvent: Flow.StepExample<Partial<Settings>> = {
  public: false,
  in: createEvent({ name: 'debug noise', timestamp: 1700000105000 }),
  mapping: { ignore: true },
  out: [],
};

/**
 * Silent rule -- mapping.silent: true sends no message.
 */
export const silentRule: Flow.StepExample<Partial<Settings>> = {
  public: false,
  description: 'A rule with silent: true sends no message.',
  in: getEvent('page view', { timestamp: 1700000106000 }),
  mapping: { silent: true },
  out: [],
};

/** A data mapping that resolves to nothing writes nothing, never the whole event. */
export const consentGatedDataDenied: Flow.StepExample<Partial<Settings>> = {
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

/**
 * The data rule of mappedData on an order without data: it resolves to
 * nothing, so no message is produced. A declared skip: an unmet mapping, not
 * a failure.
 */
export const orderCompleteWithoutData: Flow.StepExample<Partial<Settings>> = {
  public: false,
  description:
    'A data mapping that finds no data produces nothing, never the whole event: an unmet mapping, not a failure, so the push returns normally.',
  in: {
    name: 'order complete',
    entity: 'order',
    action: 'complete',
    timestamp: 1700000102000,
  },
  mapping: mappedData.mapping,
  out: [],
};
