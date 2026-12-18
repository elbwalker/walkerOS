import type {
  PushFn,
  RedisSettings,
  XaddArg,
  SerializationMode,
} from './types';
import type { WalkerOS } from '@walkeros/core';
import {
  isDefined,
  isString,
  mappedData,
  StepError,
  withoutRemoved,
} from '@walkeros/core';

// A silent rule has no XADD of its own: nothing to append.
export const push: PushFn = async function (event, context) {
  if (!context.rule?.silent) await append(event, context);
};

const append: PushFn = async function (event, context) {
  const { config, rule, logger } = context;
  const settings = config.settings;
  const client = settings?.redis?._client;
  if (!settings?.redis || !client)
    throw new StepError('Redis client not initialized', { code: 'not-ready' });
  const redis: RedisSettings = settings.redis;

  const serialization: SerializationMode = redis.serialization ?? 'json';
  const fields = toFields(event, context, serialization);
  if (!fields) {
    logger.debug('Data mapping resolved to nothing, nothing written', {
      event: event.name,
    });
    return;
  }

  // Derive stream key: rule override -> destination default
  const ruleSettings = rule?.settings ?? {};
  const streamKey = isString(ruleSettings.streamKey)
    ? ruleSettings.streamKey
    : redis.streamKey;

  // Build XADD arguments
  const args: XaddArg[] = [streamKey];

  // Optional MAXLEN trimming
  if (redis.maxLen) {
    args.push('MAXLEN');
    if (!redis.exactTrimming) args.push('~');
    args.push(redis.maxLen);
  }

  args.push('*'); // Auto-generate entry ID
  args.push(...fields); // Field-value pairs

  logger.debug('Redis XADD', { stream: streamKey });

  let entryId: string | null;
  try {
    entryId = await client.xadd(...args);
  } catch (error) {
    // The collector reports it; the client's own message stays the cause.
    throw new StepError('Redis XADD failed', {
      code: 'transport',
      cause: error,
    });
  }
  logger.debug('Redis XADD complete', { stream: streamKey, entryId });
};

/**
 * The entry's field-value pairs: of the event without the rule's `remove`
 * paths, or of the data a data mapping set (an object for `flat`); none when
 * that mapping resolved to nothing.
 */
function toFields(
  event: WalkerOS.Event,
  context: Parameters<PushFn>[1],
  serialization: SerializationMode,
): string[] | undefined {
  if (serialization === 'flat') {
    const { set, data } = mappedData(context, { object: true });
    if (!set) return flattenEvent(withoutRemoved(event, context.rule));
    return data && flattenEvent(data);
  }
  const { set, data } = mappedData(context);
  if (!set)
    return ['event', JSON.stringify(withoutRemoved(event, context.rule))];
  return isDefined(data) ? ['event', JSON.stringify(data)] : undefined;
}

function flattenEvent(event: object): string[] {
  const fields: string[] = [];
  for (const [key, value] of Object.entries(event)) {
    fields.push(
      key,
      typeof value === 'object' && value !== null
        ? JSON.stringify(value)
        : String(value),
    );
  }
  return fields;
}
