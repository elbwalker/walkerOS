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

/** Replies the same command gets again: refused, not a server state. */
const PERMANENT_REPLIES = [
  'ERR',
  'WRONGTYPE',
  'NOPERM',
  'NOAUTH',
  'WRONGPASS',
  'MOVED',
];

/** Whether sending again can help after a failure of this kind. */
export function retryableKind(kind: string | undefined): boolean {
  return !(kind && PERMANENT_REPLIES.includes(kind));
}

/**
 * The kind of an ioredis error: the first word of an error reply (WRONGTYPE)
 * or a system error's code (ECONNREFUSED).
 */
export function errorKind(error: unknown): string | undefined {
  if (!(error instanceof Error)) return undefined;
  const code = 'code' in error ? error.code : undefined;
  const text = error.name === 'ReplyError' ? error.message : code;
  return isString(text) ? text.match(/^[A-Z][A-Z0-9_]*\b/)?.[0] : undefined;
}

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

  // Redis skips an entry whose event id it still knows for this producer
  if (redis.producerId && event.id)
    args.push('IDMP', redis.producerId, event.id);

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
    // ioredis keeps the refused command on a reply's error, which can be the
    // AUTH with its password: only another error stays the cause.
    const kind = errorKind(error);
    const reply = error instanceof Error && error.name === 'ReplyError';
    throw new StepError(`Redis XADD failed${kind ? ` (${kind})` : ''}`, {
      code: 'transport',
      retryable: retryableKind(kind),
      cause: reply ? undefined : error,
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
