import type { Logger, WalkerOS } from '@walkeros/core';
import { getEvent } from '@walkeros/core';
import { startFlow } from '@walkeros/collector';
import { destinationKafka } from '..';
import type {
  Config,
  Env,
  KafkaClientMock,
  KafkaProducerMock,
  KafkaSettings,
  ProducerRecord,
} from '../types';

const LEVELS = ['ERROR', 'WARN', 'INFO', 'DEBUG'];

/** A collector with the Kafka destination on a recording producer. */
async function kafkaFlow(
  settings: Partial<KafkaSettings> = {},
  producer: Partial<KafkaProducerMock> = {},
  mapping?: Config['mapping'],
) {
  const records: ProducerRecord[] = [];
  const lines: string[] = [];
  const kafkaProducer: KafkaProducerMock = {
    connect: async () => undefined,
    disconnect: async () => undefined,
    send: async (record) => {
      records.push(record);
    },
    ...producer,
  };
  class RecordingKafka implements KafkaClientMock {
    producer() {
      return kafkaProducer;
    }
    admin(): never {
      throw new Error('not used');
    }
  }
  const env: Env = {
    Kafka: {
      Kafka: RecordingKafka,
      CompressionTypes: { None: 0, GZIP: 1, Snappy: 2, LZ4: 3, ZSTD: 4 },
    },
  };
  const handler: Logger.Handler = (level, message, context) => {
    lines.push(`${LEVELS[level]} ${message} ${JSON.stringify(context)}`);
  };
  const { collector } = await startFlow({
    logger: { level: 'DEBUG', handler },
    destinations: {
      kafka: {
        code: destinationKafka,
        config: {
          settings: {
            kafka: {
              brokers: ['localhost:9092'],
              topic: 'walkeros-events',
              ...settings,
            },
          },
          mapping,
        },
        env,
      },
    },
  });
  const push = async (event: WalkerOS.DeepPartialEvent) =>
    (await collector.push(event)).failed?.kafka?.reason;
  const warnings = () => lines.filter((line) => line.startsWith('WARN'));
  return { push, records, lines, warnings };
}

describe('message key', () => {
  it.each([
    ['an object', { id: 'a' }, 'object'],
    ['a boolean', true, 'boolean'],
  ])('fails a key that resolves to no string (%s)', async (_, id, type) => {
    const { push, records } = await kafkaFlow({ key: 'data.id' });

    const reason = await push(getEvent('order complete', { data: { id } }));

    expect(reason).toMatchObject({ code: 'missing-input', retryable: false });
    expect(reason?.message).toBe(
      `Kafka key data.id (settings.kafka.key) resolved to type ${type}; a key is a string`,
    );
    expect(records).toEqual([]);
  });

  it('sends a numeric key as its text', async () => {
    const { push, records, warnings } = await kafkaFlow({ key: 'data.id' });

    const event = getEvent('order complete', { data: { id: 1000 } });
    expect(await push(event)).toBeUndefined();

    expect(records[0].messages[0].key).toBe('1000');
    expect(warnings()).toEqual([]);
  });

  it('names the rule setting of a key that is no string', async () => {
    const { push, records } = await kafkaFlow(
      { key: 'data.name' },
      {},
      { order: { complete: { settings: { key: 'data.id' } } } },
    );

    const reason = await push(
      getEvent('order complete', { data: { id: true } }),
    );

    expect(reason?.message).toContain('data.id (rule settings.key)');
    expect(records).toEqual([]);
  });

  it.each([
    ['is missing', {}],
    ['is empty', { group: '' }],
  ])(
    'sends the event-name key with one WARN when the key path finds nothing (%s)',
    async (_, data) => {
      const { push, records, warnings } = await kafkaFlow({
        key: 'data.group',
      });

      await push(getEvent('page view', { data }));
      await push(getEvent('page view', { data }));

      expect(records.map(({ messages }) => messages[0].key)).toEqual([
        'page_view',
        'page_view',
      ]);
      expect(warnings()).toHaveLength(1);
      expect(warnings()[0]).toContain(
        'Kafka key data.group (settings.kafka.key) found no value: the event name is the key',
      );
    },
  );
});

it('gives a record the receipt time when the event time lies ahead of this clock', async () => {
  const { push, records } = await kafkaFlow();
  const before = Date.now();

  await push(getEvent('page view', { timestamp: 4102444800000 }));

  const [message] = records[0].messages;
  expect(Number(message.timestamp)).toBeGreaterThanOrEqual(before);
  expect(Number(message.timestamp)).toBeLessThanOrEqual(Date.now());
  expect(JSON.parse(message.value).timestamp).toBe(4102444800000);
});

it('gives a record the receipt time when the event time is no number', async () => {
  const { push, records } = await kafkaFlow();
  const before = Date.now();
  // As a sender outside TypeScript may post it
  const event = JSON.parse(
    JSON.stringify({
      ...getEvent('page view'),
      timestamp: '2026-12-21T10:00:00Z',
    }),
  );

  await push(event);

  const { timestamp } = records[0].messages[0];
  expect(Number(timestamp)).toBeGreaterThanOrEqual(before);
  expect(Number(timestamp)).toBeLessThanOrEqual(Date.now());
});

describe('failures', () => {
  it.each([
    [
      'refused by the broker',
      Object.assign(new Error('SASL PLAIN authentication failed'), {
        name: 'KafkaJSSASLAuthenticationError',
        retriable: false,
      }),
      false,
    ],
    [
      'out of retries',
      Object.assign(new Error('connect ECONNREFUSED'), {
        name: 'KafkaJSNumberOfRetriesExceeded',
        retriable: false,
        retryCount: 2,
      }),
      true,
    ],
    ['with any other error', new Error('socket reset'), true],
  ])(
    'takes kafkajs retriable for a failed connect (%s)',
    async (_, error, retryable) => {
      const { push } = await kafkaFlow(
        {},
        { connect: () => Promise.reject(error) },
      );

      expect(await push(getEvent('page view'))).toMatchObject({
        code: 'transport',
        message: 'Kafka producer connect failed',
        retryable,
      });
    },
  );

  it('names a broker without the credentials written into its address', async () => {
    const { push, lines } = await kafkaFlow(
      { brokers: ['kafka://svc-user:s3cret@kafka1:9092', 'kafka2:9092'] },
      {
        send: () =>
          Promise.reject(
            Object.assign(new Error('unknown topic'), {
              type: 'UNKNOWN_TOPIC_OR_PARTITION',
            }),
          ),
      },
    );

    const reason = await push(getEvent('page view'));

    expect(reason?.message).toContain('on cluster kafka1:9092,kafka2:9092');
    expect(`${reason?.message} ${lines.join(' ')}`).not.toMatch(
      /svc-user|s3cret/,
    );
  });
});
