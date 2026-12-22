import type {
  Destination,
  Env,
  KafkaClientMock,
  KafkaClientConfig,
  KafkaClientConstructor,
  ProducerConfig,
} from './types';
import { StepError } from '@walkeros/core';
import { retryBudget } from '@walkeros/server-core';
import { getConfig, isKafkaEnv } from './config';
import { push } from './push';
import { setup } from './setup';

// Types re-export
export * as DestinationKafka from './types';

export const destinationKafka: Destination = {
  type: 'kafka',

  config: {},

  setup,

  async init({ config: partialConfig, env, logger }) {
    const config = getConfig(partialConfig);
    const kafka = config.settings.kafka;

    if (kafka.acks === 0)
      logger.warn(
        'Kafka acks 0: the broker sends no answer, so every push counts delivered whether or not the broker wrote it',
      );

    // Skip creation if a producer has already been wired in (testing).
    if (kafka._producer) return config;

    let Constructor: KafkaClientConstructor | undefined;

    // Prefer env-injected constructor (testing, dependency injection).
    if (isKafkaEnv(env)) {
      const envTyped = env as Env;
      Constructor = envTyped.Kafka?.Kafka;
    }

    // Production path: load real kafkajs SDK.
    if (!Constructor) {
      try {
        // Use dynamic require to allow tests to mock via jest.mock('kafkajs').
        const kafkajs = require('kafkajs') as {
          Kafka: KafkaClientConstructor;
        };
        Constructor = kafkajs.Kafka;
      } catch (err) {
        throw new StepError('Failed to load kafkajs', {
          code: 'not-ready',
          cause: err,
        });
      }
    }

    // The SDK's own retry ends within config.timeout: a quarter of it per
    // request, two retries a tenth of it apart. A value set in the settings
    // wins.
    const budget = retryBudget(partialConfig.timeout);
    const clientConfig: KafkaClientConfig = {
      clientId: kafka.clientId,
      brokers: kafka.brokers,
      ssl: kafka.ssl,
      sasl: kafka.sasl,
      connectionTimeout: kafka.connectionTimeout,
      requestTimeout: kafka.requestTimeout ?? budget.attempt,
      retry: kafka.retry ?? {
        retries: budget.retries,
        initialRetryTime: budget.wait,
        maxRetryTime: budget.wait,
        factor: 0,
        multiplier: 1,
      },
    };

    const client: KafkaClientMock = new Constructor(clientConfig);

    const producerConfig: ProducerConfig = {
      allowAutoTopicCreation: kafka.allowAutoTopicCreation,
      idempotent: kafka.idempotent,
    };

    // The producer connects at the first push, so init stays offline.
    kafka._producer = client.producer(producerConfig);

    return config;
  },

  async push(event, context) {
    return await push(event, context);
  },

  async destroy({ config }) {
    const kafka = config?.settings?.kafka;
    const producer = kafka?._producer;
    if (kafka && producer) {
      try {
        await producer.disconnect();
      } finally {
        kafka._producer = undefined;
        kafka._connected = undefined;
      }
    }
  },
};

export default destinationKafka;
