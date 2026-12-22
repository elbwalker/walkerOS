import { getEvent, isObject } from '@walkeros/core';
import { startFlow } from '@walkeros/collector';
import { expectSimulationResolves } from '@walkeros/core/dev';
import { destinationKafka } from '..';
import { examples } from '../dev';
import type {
  Env,
  KafkaAdminMock,
  KafkaClientMock,
  KafkaProducerMock,
  ProducerRecord,
} from '../types';

type CallRecord = [string, ...unknown[]];

/**
 * Recording Env -- wraps a mock kafkajs Kafka constructor whose producer.send
 * appends to a shared call log as ['producer.send', ProducerRecord].
 */
function spyEnv(): { env: Env; collected: () => CallRecord[] } {
  const calls: CallRecord[] = [];

  const producer: KafkaProducerMock = {
    connect: () => Promise.resolve(),
    disconnect: () => Promise.resolve(),
    send: async (record: ProducerRecord) => {
      calls.push(['producer.send', record]);
      return [];
    },
  };

  // Step examples never invoke admin(); this is a typecheck-only stub so
  // RecordingKafka satisfies the KafkaClientMock interface.
  const adminStub: KafkaAdminMock = {
    connect: () => Promise.resolve(),
    disconnect: () => Promise.resolve(),
    createTopics: () => Promise.resolve(true),
    fetchTopicMetadata: () => Promise.resolve({ topics: [] }),
    describeConfigs: () => Promise.resolve({ resources: [] }),
  };

  class RecordingKafka implements KafkaClientMock {
    constructor(_config: unknown) {}
    producer(): KafkaProducerMock {
      return producer;
    }
    admin(): KafkaAdminMock {
      return adminStub;
    }
  }

  return {
    env: {
      Kafka: {
        Kafka: RecordingKafka,
        CompressionTypes: { None: 0, GZIP: 1, Snappy: 2, LZ4: 3, ZSTD: 4 },
      },
    },
    collected: () => calls,
  };
}

it('leaves a removed field out of the event it produces', async () => {
  const { env, collected } = spyEnv();
  const { elb } = await startFlow();
  elb('walker destination', {
    code: { ...destinationKafka, env },
    config: {
      settings: {
        kafka: { brokers: ['localhost:9092'], topic: 'walkeros-events' },
      },
      mapping: { product: { view: { remove: ['user.email'] } } },
    },
  });

  await elb(
    getEvent('product view', { user: { email: 'person@example.com' } }),
  );
  await new Promise((resolve) => setImmediate(resolve));

  const sent = JSON.stringify(collected());
  expect(collected()).toHaveLength(1);
  expect(sent).toContain('product view');
  expect(sent).not.toContain('person@example.com');
});

// Every example's out runs in the conformance test (the kit's item 1).
it('declares simulation paths that resolve', () =>
  expectSimulationResolves(examples.env));

// Event timestamps are epoch milliseconds: a seconds-sized value reads as 1970.
it('uses millisecond timestamps in every step example', () => {
  for (const example of Object.values(examples.step))
    if (isObject(example.in))
      expect(example.in.timestamp).toBeGreaterThan(1e12);
});
