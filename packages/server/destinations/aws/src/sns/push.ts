import type { PushFn, Mapping } from './types';
import type { Mapping as WalkerOSMapping, Collector } from '@walkeros/core';
import { PublishCommand } from '@aws-sdk/client-sns';
import {
  getMappingValue,
  isDefined,
  isObject,
  mappedData,
  reportCause,
  StepError,
  stepId,
} from '@walkeros/core';
import { resolveSettings } from './config';
import type { DeliveryTarget } from '../lib/errors';
import { fromSdkError, localError } from '../lib/errors';
import { toPayload } from '../lib/payload';

/**
 * The attributes SNS delivers with raw message delivery. For a message with
 * more, SNS accepts the publish and discards the delivery.
 */
const MAX_RAW_ATTRIBUTES = 10;

interface MessageAttribute {
  DataType: string;
  StringValue?: string;
  BinaryValue?: Uint8Array;
}

function isMessageAttribute(value: unknown): value is MessageAttribute {
  return isObject(value) && typeof value.DataType === 'string';
}

/** The type of a value SNS has no form for, as a failure names it. */
function typeName(value: unknown): string {
  return Array.isArray(value) ? 'list' : typeof value;
}

/**
 * A resolved value as SNS types an attribute: a string, a boolean as its text,
 * a number, a list as JSON, or the SDK's own `{ DataType, ... }` as written. Any
 * other value fails the push, since a subscription's filter policy could not
 * match it.
 */
function attributeOf(key: string, value: unknown): MessageAttribute {
  if (isMessageAttribute(value)) return value;
  if (typeof value === 'string' || typeof value === 'boolean')
    return { DataType: 'String', StringValue: String(value) };
  if (typeof value === 'number')
    return { DataType: 'Number', StringValue: String(value) };
  if (Array.isArray(value))
    return { DataType: 'String.Array', StringValue: JSON.stringify(value) };
  throw new StepError(
    `SNS message attribute ${key} resolved to a ${typeName(value)}; an attribute is a string, a number, a boolean or a list`,
    { code: 'missing-input' },
  );
}

/** The rule's attributes, resolved per event; one without a value is left out. */
async function resolveMessageAttributes(
  event: Parameters<PushFn>[0],
  source: WalkerOSMapping.Map | undefined,
  { collector, logger, id }: Parameters<PushFn>[1],
): Promise<Record<string, MessageAttribute> | undefined> {
  const attributes: Record<string, MessageAttribute> = {};
  for (const [key, mapping] of Object.entries(source ?? {})) {
    const value = await getMappingValue(event, mapping, { collector });
    if (value !== undefined && value !== null)
      attributes[key] = attributeOf(key, value);
  }

  const warn = (code: string, message: string) =>
    reportCause(
      collector,
      logger,
      { step: stepId('destination', id), code },
      message,
      { event: event.name },
      'warn',
    );
  const names = Object.keys(attributes);
  const empty = names.filter((key) => attributes[key].StringValue === '');
  if (empty.length)
    warn(
      'mapping',
      `SNS refuses an empty attribute value, sent as mapped: ${empty.join(', ')}`,
    );
  if (names.length > MAX_RAW_ATTRIBUTES)
    warn(
      'attribute-limit',
      `SNS discards a message with more than ten attributes for a subscription with raw message delivery: this one carries ${names.length}`,
    );
  return names.length ? attributes : undefined;
}

function isMapping(value: unknown): value is Mapping {
  return typeof value === 'object' && value !== null;
}

/** A FIFO id, which SNS takes as a string; `undefined` without a value. A number goes as its text. */
async function resolveId(
  name: 'messageGroupId' | 'messageDeduplicationId',
  event: Parameters<PushFn>[0],
  mapping: WalkerOSMapping.Value | undefined,
  collector: Collector.Instance,
): Promise<string | undefined> {
  if (mapping === undefined) return undefined;
  const value = await getMappingValue(event, mapping, { collector });
  if (value === undefined || value === null || value === '') return undefined;
  if (typeof value === 'string') return value;
  if (Number.isFinite(value)) return String(value);
  throw new StepError(
    `SNS ${name} resolved to a ${typeName(value)}; it is a string`,
    { code: 'missing-input' },
  );
}

/**
 * Publishes one event. Resolves once SNS accepted the message, else throws an
 * `StepError`; the collector logs it, so SNS logs no error of its own.
 */
export const push: PushFn = async function (event, context) {
  // A silent rule has no message of its own: nothing to publish.
  if (!context.rule?.silent) await publish(event, context);
};

const publish: PushFn = async function (event, context) {
  const { config, env, rule, collector, logger, id } = context;
  const settings = resolveSettings(config.settings);
  const { runtime } = settings;

  const mapped = mappedData(context);
  if (mapped.set && !isDefined(mapped.data)) {
    logger.debug('Data mapping resolved to nothing, nothing written', {
      event: event.name,
    });
    return;
  }

  // Tracked, so destroy waits for a first-publish account lookup too.
  const topicArn = await runtime.inflight.track(runtime.topicArn());
  const target: DeliveryTarget = {
    service: 'SNS',
    resource: topicArn,
    region: settings.region,
    id,
  };

  const ruleSettings: Mapping = isMapping(rule?.settings) ? rule.settings : {};

  const messageGroupId = await resolveId(
    'messageGroupId',
    event,
    ruleSettings.messageGroupId,
    collector,
  );

  const fifo = topicArn.endsWith('.fifo');
  // The event id is the dedup key everywhere, so a FIFO topic gets it unless
  // a rule maps its own.
  const messageDeduplicationId =
    (await resolveId(
      'messageDeduplicationId',
      event,
      ruleSettings.messageDeduplicationId,
      collector,
    )) ?? (fifo && event.id ? event.id : undefined);

  const messageAttributes = await resolveMessageAttributes(
    event,
    ruleSettings.messageAttributes,
    context,
  );

  let message: string;
  try {
    message = JSON.stringify(toPayload(event, mapped, rule));
  } catch (error) {
    throw localError(
      target,
      'InvalidRecord',
      'The message does not serialize to JSON.',
      error,
    );
  }

  const input: {
    TopicArn: string;
    Message: string;
    MessageGroupId?: string;
    MessageDeduplicationId?: string;
    MessageAttributes?: Record<string, MessageAttribute>;
  } = { TopicArn: topicArn, Message: message };
  if (messageGroupId) input.MessageGroupId = messageGroupId;
  if (messageDeduplicationId)
    input.MessageDeduplicationId = messageDeduplicationId;
  if (messageAttributes) input.MessageAttributes = messageAttributes;

  const Command = env?.AWS?.PublishCommand ?? PublishCommand;
  const started = Date.now();
  let attempts: number | undefined;
  try {
    const response = await runtime.inflight.track(
      settings.client.send(new Command(input)),
    );
    attempts = readAttempts(response);
  } catch (error) {
    attempts = readAttempts(error);
    throw fromSdkError(error, target);
  } finally {
    logger.debug('SNS Publish', {
      topicArn,
      fifo,
      event: event.name,
      attempts,
      ms: Date.now() - started,
    });
  }
};

function readAttempts(value: unknown): number | undefined {
  if (typeof value !== 'object' || value === null || !('$metadata' in value))
    return undefined;
  const metadata = value.$metadata;
  if (typeof metadata !== 'object' || metadata === null) return undefined;
  return 'attempts' in metadata && typeof metadata.attempts === 'number'
    ? metadata.attempts
    : undefined;
}
