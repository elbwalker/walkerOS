const mockKafkaConfigs: unknown[] = [];

jest.mock('kafkajs', () => ({
  __esModule: true,
  Kafka: class {
    constructor(config: unknown) {
      mockKafkaConfigs.push(config);
    }
    producer() {
      return {
        connect: () => Promise.resolve(),
        disconnect: () => Promise.resolve(),
        send: () => Promise.resolve([]),
      };
    }
  },
}));

import { destinationKafka } from '..';
import type { Settings } from '../types';

function makeLogger() {
  return {
    log: jest.fn(),
    info: jest.fn(),
    warn: jest.fn(),
    error: jest.fn(),
    debug: jest.fn(),
    throw: jest.fn((msg: string) => {
      throw new Error(msg);
    }),
  };
}

describe('init', () => {
  it('throws when brokers are missing', async () => {
    const logger = makeLogger();

    await expect(
      destinationKafka.init!({
        config: { settings: { kafka: { topic: 'test' } } },
        logger,
        id: 'test',
      } as never),
    ).rejects.toThrow('brokers');
  });

  it('throws when topic is missing', async () => {
    const logger = makeLogger();

    await expect(
      destinationKafka.init!({
        config: { settings: { kafka: { brokers: ['localhost:9092'] } } },
        logger,
        id: 'test',
      } as never),
    ).rejects.toThrow('topic');
  });

  it('creates a producer on valid config, without connecting it', async () => {
    const logger = makeLogger();
    const result = await destinationKafka.init!({
      config: {
        settings: {
          kafka: { brokers: ['localhost:9092'], topic: 'walkeros-events' },
        },
      },
      logger,
      id: 'test',
    } as never);

    const settings = (result as { settings: Settings }).settings;
    expect(settings.kafka._producer).toBeDefined();
  });

  it.each([
    [10000, { requestTimeout: 2500, wait: 1000 }],
    [4000, { requestTimeout: 1000, wait: 400 }],
  ])(
    'retries only inside config.timeout %i',
    async (timeout, { requestTimeout, wait }) => {
      mockKafkaConfigs.length = 0;
      await destinationKafka.init!({
        config: {
          timeout,
          settings: {
            kafka: { brokers: ['localhost:9092'], topic: 'walkeros-events' },
          },
        },
        logger: makeLogger(),
        id: 'test',
      } as never);

      expect(mockKafkaConfigs[0]).toMatchObject({
        requestTimeout,
        retry: {
          retries: 2,
          initialRetryTime: wait,
          maxRetryTime: wait,
          factor: 0,
          multiplier: 1,
        },
      });
    },
  );

  it.each([
    [0, 1],
    [1, 0],
    [-1, 0],
    [undefined, 0],
  ])(
    'warns once at init that acks 0 reads no broker answer (acks %s)',
    async (acks, warnings) => {
      const logger = makeLogger();
      await destinationKafka.init!({
        config: {
          settings: {
            kafka: {
              brokers: ['localhost:9092'],
              topic: 'walkeros-events',
              acks,
            },
          },
        },
        logger,
        id: 'test',
      } as never);

      expect(logger.warn).toHaveBeenCalledTimes(warnings);
      if (warnings)
        expect(logger.warn).toHaveBeenCalledWith(
          'Kafka acks 0: the broker sends no answer, so every push counts delivered whether or not the broker wrote it',
        );
    },
  );

  it('passes a set retry and requestTimeout unchanged', async () => {
    mockKafkaConfigs.length = 0;
    const retry = { retries: 7, initialRetryTime: 100 };
    await destinationKafka.init!({
      config: {
        settings: {
          kafka: {
            brokers: ['localhost:9092'],
            topic: 'walkeros-events',
            requestTimeout: 30000,
            retry,
          },
        },
      },
      logger: makeLogger(),
      id: 'test',
    } as never);

    expect(mockKafkaConfigs[0]).toEqual(
      expect.objectContaining({ requestTimeout: 30000, retry }),
    );
  });
});

describe('destroy', () => {
  it('calls producer.disconnect and clears the reference', async () => {
    const disconnect = jest.fn().mockResolvedValue(undefined);
    const settings: Settings = {
      kafka: {
        brokers: ['localhost:9092'],
        topic: 'walkeros-events',
        _producer: {
          connect: () => Promise.resolve(),
          disconnect,
          send: () => Promise.resolve([]),
        },
      },
    };

    await destinationKafka.destroy!({ config: { settings } } as never);

    expect(disconnect).toHaveBeenCalledTimes(1);
    expect(settings.kafka._producer).toBeUndefined();
  });

  it('does nothing when no producer exists', async () => {
    const settings: Settings = {
      kafka: { brokers: ['localhost:9092'], topic: 'walkeros-events' },
    };
    // Should not throw
    await destinationKafka.destroy!({ config: { settings } } as never);
  });
});
