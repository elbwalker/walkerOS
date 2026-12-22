import type {
  PushFn,
  KafkaSettings,
  Env,
  ProducerMessage,
  ProducerRecord,
  KafkaProducerMock,
} from './types';
import {
  getMappingValue,
  isDefined,
  isNumber,
  isString,
  mappedData,
  reportCause,
  StepError,
  stepId,
  withoutRemoved,
} from '@walkeros/core';
import { brokerNames, getCompressionType } from './config';

const UNKNOWN_TOPIC_CODE = 3;
const UNKNOWN_TOPIC_TYPE = 'UNKNOWN_TOPIC_OR_PARTITION';

function hasCodeOrType(
  err: unknown,
): err is { code?: unknown; type?: unknown } {
  return (
    typeof err === 'object' && err !== null && ('code' in err || 'type' in err)
  );
}

function isUnknownTopicError(err: unknown): boolean {
  if (!hasCodeOrType(err)) return false;
  return err.code === UNKNOWN_TOPIC_CODE || err.type === UNKNOWN_TOPIC_TYPE;
}

/**
 * kafkajs's own classification of a failed connect or send. Its errors carry
 * `retriable`; its retry wraps an error it gave up on: one no retry fixes
 * (MESSAGE_TOO_LARGE) stays not retriable, while running out of retries on
 * one it does retry (KafkaJSNumberOfRetriesExceeded, which carries
 * `retryCount`) can succeed at a later send. Undefined for any other error.
 */
function kafkaRetriable(error: unknown): boolean | undefined {
  if (typeof error !== 'object' || error === null) return undefined;
  const retriable: unknown = Reflect.get(error, 'retriable');
  if (typeof retriable !== 'boolean') return undefined;
  if (typeof Reflect.get(error, 'retryCount') === 'number') return true;
  return retriable;
}

/**
 * The producer's connection, opened once at the first push; a failed
 * connect fails that push and is tried again at the next one.
 */
function connected(
  kafka: KafkaSettings,
  producer: KafkaProducerMock,
): Promise<void> {
  if (!kafka._connected) {
    const connecting = producer.connect().catch((error: unknown) => {
      throw new StepError('Kafka producer connect failed', {
        code: 'transport',
        retryable: kafkaRetriable(error),
        cause: error,
      });
    });
    connecting.catch(() => {
      if (kafka._connected === connecting) kafka._connected = undefined;
    });
    kafka._connected = connecting;
  }
  return kafka._connected;
}

// A silent rule has no message of its own: nothing to send.
export const push: PushFn = async function (event, context) {
  if (!context.rule?.silent) await send(event, context);
};

const send: PushFn = async function (event, context) {
  const { config, rule, env, logger, id } = context;
  const kafka = config.settings?.kafka;
  const producer = kafka?._producer;
  if (!kafka || !producer)
    throw new StepError('Kafka producer not initialized', {
      code: 'not-ready',
    });

  const mapped = mappedData(context);
  if (mapped.set && !isDefined(mapped.data)) {
    logger.debug('Data mapping resolved to nothing, nothing written', {
      event: event.name,
    });
    return;
  }

  // Derive event name (rule.name overrides)
  const eventName = isString(rule?.name) ? rule.name : event.name;

  // Derive topic: rule override -> destination default
  const ruleSettings = rule?.settings ?? {};
  const topic = isString(ruleSettings.topic) ? ruleSettings.topic : kafka.topic;

  const key = await deriveKey(event, eventName, context);

  // Serialize message value: the event, or the data a data mapping set
  const value = JSON.stringify(
    mapped.set ? mapped.data : withoutRemoved(event, rule),
  );

  // Build headers
  const headers: Record<string, string> = {
    'content-type': 'application/json',
    ...(kafka.headers ?? {}),
  };

  // Resolve compression codec via env lookup
  const envTyped = env as Env | undefined;
  const compression = getCompressionType(kafka.compression, envTyped);

  // A topic refuses a record time over an hour ahead of the broker's clock, so
  // an event from a device whose clock runs fast gets the receipt time. So does
  // one whose time is no number, which Kafka would store as 1970.
  const now = Date.now();
  const time: unknown = event.timestamp;
  const message: ProducerMessage = {
    key,
    value,
    headers,
    timestamp: String(isNumber(time) && time < now ? time : now),
  };

  const record: ProducerRecord = {
    topic,
    messages: [message],
    acks: kafka.acks ?? -1,
    compression,
  };

  if (kafka.timeout !== undefined) record.timeout = kafka.timeout;

  logger.debug('Kafka push', { topic, event: eventName });

  await connected(kafka, producer);
  try {
    await producer.send(record);
  } catch (error) {
    // The collector reports it; the client's own message stays the cause.
    if (isUnknownTopicError(error))
      throw new StepError(
        `Kafka topic "${topic}" not found on cluster ${brokerNames(kafka.brokers)}. ` +
          `Run "walkeros setup destination.${id}" with explicit ` +
          `{ numPartitions, replicationFactor } to create it.`,
        { code: 'config', cause: error },
      );
    throw new StepError('Kafka push failed', {
      code: 'transport',
      retryable: kafkaRetriable(error),
      cause: error,
    });
  }
};

/**
 * The message key: the value of the rule's or the settings' key path, else
 * the event name with spaces replaced for partition-friendly keys.
 */
async function deriveKey(
  event: Parameters<PushFn>[0],
  eventName: string,
  { config, rule, collector, logger, id }: Parameters<PushFn>[1],
): Promise<string> {
  const ruleKey = rule?.settings?.key;
  const keyPath = isString(ruleKey) ? ruleKey : config.settings?.kafka?.key;
  if (keyPath) {
    const resolved = await getMappingValue(event, keyPath, { collector });
    if (isString(resolved) && resolved.length > 0) return resolved;
    if (Number.isFinite(resolved)) return String(resolved);

    const setting = isString(ruleKey)
      ? 'rule settings.key'
      : 'settings.kafka.key';
    const name = `Kafka key ${keyPath} (${setting})`;
    if (isDefined(resolved) && resolved !== null && resolved !== '')
      throw new StepError(
        `${name} resolved to type ${typeof resolved}; a key is a string`,
        { code: 'missing-input' },
      );
    reportCause(
      collector,
      logger,
      { step: stepId('destination', id), code: 'mapping' },
      `${name} found no value: the event name is the key`,
      { event: event.name },
      'warn',
    );
  }
  return eventName.replace(/\s+/g, '_');
}
