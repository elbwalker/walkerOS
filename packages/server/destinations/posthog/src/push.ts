import type { Collector, Destination, Logger, WalkerOS } from '@walkeros/core';
import type {
  PostHogClient,
  PushBatchFn,
  PushFn,
  Rule,
  Settings,
} from './types';
import { createHash } from 'crypto';
import {
  getMappingValue,
  isArray,
  isObject,
  isString,
  mappedData,
  type MappedDataContext,
  reportCause,
  StepError,
  stepId,
} from '@walkeros/core';
import { batchOutcome } from '@walkeros/server-core';

/**
 * Run one flush to its end. The SDK reports a failed send as an `error`
 * event and a rejected flush; the call listens for the event while it runs.
 * Sends never overlap (`exclusive`), so the event belongs to this flush.
 */
async function call(
  client: PostHogClient,
  message: string,
  send: () => unknown,
): Promise<void> {
  let failure: unknown;
  const off = client.on?.('error', (error) => {
    failure = failure ?? error;
  });
  try {
    await send();
  } catch (error) {
    failure = failure ?? error;
  } finally {
    off?.();
  }
  if (failure === undefined) return;
  const status = fieldOf(failure, 'status');
  // A request that got no answer stays in the SDK's queue for its next flush.
  const kept = fieldOf(failure, 'name') === 'PostHogFetchNetworkError';
  throw new StepError(
    kept
      ? `${message}: no answer, the SDK sends these events again with its next flush`
      : message,
    {
      code: timedOut(failure) ? 'timeout' : 'transport',
      status: typeof status === 'number' ? status : undefined,
      cause: failure,
    },
  );
}

/** A field of a thrown value, which can be anything. */
function fieldOf(error: unknown, key: string): unknown {
  return typeof error === 'object' && error !== null
    ? Reflect.get(error, key)
    : undefined;
}

/**
 * Whether the SDK's last request timed out: it aborts a request after
 * `requestTimeout` and reports a network error carrying the abort.
 */
function timedOut(error: unknown): boolean {
  if (typeof error !== 'object' || error === null) return false;
  const name: unknown = Reflect.get(error, 'name');
  if (name === 'AbortError' || name === 'TimeoutError') return true;
  return timedOut(Reflect.get(error, 'error') ?? Reflect.get(error, 'cause'));
}

/**
 * The uuid PostHog deduplicates a captured event by, derived from the event
 * id: the same event resent gets the same uuid. PostHog takes only a UUID,
 * so the id is hashed into one (RFC 9562 version 8, name based).
 */
function uuidOf(id: string): string {
  const hex = createHash('sha256').update(id).digest('hex');
  const variant = ((parseInt(hex[16], 16) & 0x3) | 0x8).toString(16);
  return [
    hex.slice(0, 8),
    hex.slice(8, 12),
    `8${hex.slice(13, 16)}`,
    `${variant}${hex.slice(17, 20)}`,
    hex.slice(20, 32),
  ].join('-');
}

/**
 * A configured mapping that resolved to nothing skips its call: a declared
 * skip, said once at DEBUG with the event and the mapping key, never the
 * value, so a wrong mapping path does not look like an event without data.
 */
function skipped(
  logger: Logger.Instance,
  event: WalkerOS.Event,
  call: string,
  key: string,
): void {
  logger.debug(`PostHog skipped ${call}: ${key} resolved to nothing`, {
    event: event.name,
  });
}

/**
 * Run one queueing call. A call the client throws on is refused: it never
 * reaches PostHog, and the same call is refused again. An injected client
 * may answer with a promise, whose rejection is a failed send.
 */
async function queue(message: string, send: () => unknown): Promise<void> {
  let answer: unknown;
  try {
    answer = send();
  } catch (error) {
    throw new StepError(message, { code: 'missing-input', cause: error });
  }
  try {
    await answer;
  } catch (error) {
    throw new StepError(message, { code: 'transport', cause: error });
  }
}

/**
 * Whether an identify mapping names a distinctId. A named one identifies
 * the event alone: an event.user fallback would refill an id its consent
 * gate removed.
 */
export function namesDistinctId(mapping: unknown): boolean {
  if (isArray(mapping)) return mapping.some(namesDistinctId);
  return (
    isObject(mapping) && isObject(mapping.map) && 'distinctId' in mapping.map
  );
}

/** A mapped id PostHog takes: a string, or a number sent as resolved. */
function idOf(value: unknown): string | number | undefined {
  if (typeof value === 'number' || (isString(value) && value)) return value;
  return undefined;
}

/**
 * One send at a time per client: its calls queued, then one flush. A flush
 * sends the whole queue, so a send that overlapped another could be carried,
 * and failed, by the other's request without hearing of it.
 */
function exclusive(
  settings: Partial<Settings>,
  task: () => Promise<void>,
): Promise<void> {
  const running = (settings._sending ?? Promise.resolve()).then(task);
  settings._sending = running.catch(() => undefined);
  return running;
}

/** The settings and client init resolved, or a StepError. */
function clientOf(settings: Partial<Settings> | undefined): {
  settings: Partial<Settings>;
  client: PostHogClient;
} {
  const client = settings?.client;
  if (!settings || !client)
    throw new StepError('PostHog client not initialized', {
      code: 'not-ready',
    });
  return { settings, client };
}

/** One event: its calls queued and sent by one flush. */
export const push: PushFn = async function (
  event,
  { config, rule, data, collector, logger, id },
) {
  const { settings, client } = clientOf(config.settings);
  await exclusive(settings, async () => {
    await send(
      event,
      rule,
      { config, rule, data, collector, logger, id },
      settings,
      client,
      collector,
      logger,
    );
    await call(client, 'PostHog send failed', () => client.flush());
  });
};

/**
 * A flushed `config.batch` batch: every entry's calls queued, then one flush
 * sends them. An entry whose calls could not be queued fails alone; a failed
 * flush fails the batch, since PostHog answers a request as a whole.
 */
export const pushBatch: PushBatchFn = async function (
  batch,
  { config, collector, logger, id },
) {
  const { settings, client } = clientOf(config.settings);
  const failed: Destination.BatchFailure[] = [];
  let sendError: unknown;

  await exclusive(settings, async () => {
    const queued: number[] = [];
    for (const [index, entry] of batch.entries.entries())
      await send(
        entry.event,
        entry.rule,
        { config, rule: entry.rule, data: entry.data, collector, logger, id },
        settings,
        client,
        collector,
        logger,
      ).then(
        () => queued.push(index),
        (error: unknown) => failed.push({ index, error }),
      );

    // One request carries every queued entry: a failed flush fails them all.
    if (queued.length)
      await call(client, 'PostHog send failed', () => client.flush()).catch(
        (error: unknown) => {
          sendError = error;
          for (const index of queued) failed.push({ index, error });
        },
      );
  });

  return batchOutcome(batch.entries.length, failed, sendError);
};

/** The calls of one event (identify, group identify, capture). */
async function send(
  event: WalkerOS.Event,
  rule: Rule | undefined,
  context: MappedDataContext,
  settings: Partial<Settings>,
  client: PostHogClient,
  collector: Collector.Instance,
  logger: Logger.Instance,
): Promise<void> {
  const mappingSettings = (rule?.settings || {}) as Record<string, unknown>;
  // Values sent as resolved outside PostHog's documented type.
  const fields: string[] = [];

  // Resolve distinctId: rule-level identify wins over destination-level
  const identifyMapping = mappingSettings.identify ?? settings.identify;
  let distinctId: string | number | undefined;
  let identifyResolved: Record<string, unknown> | undefined;

  if (identifyMapping !== undefined) {
    const resolved = await getMappingValue(event, identifyMapping, {
      collector,
    });
    if (isObject(resolved)) {
      identifyResolved = resolved as Record<string, unknown>;
      distinctId = idOf(identifyResolved.distinctId);
    } else skipped(logger, event, 'identify', 'identify');
  }
  if (typeof distinctId === 'number') fields.push('distinctId');

  // Without a named distinctId: the event's user ids
  if (distinctId === undefined && !namesDistinctId(identifyMapping))
    distinctId = [event.user?.id, event.user?.hash, event.user?.session]
      .map(idOf)
      .find((id) => id !== undefined)
      ?.toString();

  // 1. Identity - if $set or $set_once present, call client.identify()
  if (identifyResolved) {
    const $set = isObject(identifyResolved.$set)
      ? (identifyResolved.$set as Record<string, unknown>)
      : undefined;
    const $setOnce = isObject(identifyResolved.$set_once)
      ? (identifyResolved.$set_once as Record<string, unknown>)
      : undefined;

    if (distinctId === undefined)
      skipped(logger, event, 'identify', 'distinctId');
    else if ($set || $setOnce) {
      const properties: Record<string, unknown> = {};
      if ($set) properties.$set = $set;
      if ($setOnce) properties.$set_once = $setOnce;
      await queue('PostHog identify failed', () =>
        client.identify({ distinctId, properties }),
      );
    }
  }

  // 2. Group - resolve group mapping (rule-level wins)
  const groupMapping = mappingSettings.group ?? settings.group;
  let groups: Record<string, string | number> | undefined;

  if (groupMapping !== undefined) {
    const resolved = await getMappingValue(event, groupMapping, {
      collector,
    });
    if (isObject(resolved)) {
      const groupResolved = resolved as Record<string, unknown>;
      const type = groupResolved.type;
      const key = groupResolved.key;
      const properties = isObject(groupResolved.properties)
        ? (groupResolved.properties as Record<string, unknown>)
        : undefined;

      if (
        (isString(type) || typeof type === 'number') &&
        (isString(key) || typeof key === 'number')
      ) {
        if (typeof type === 'number') fields.push('group.type');
        // If properties present, call groupIdentify
        // No immediate variant: queued, then flushed in this push.
        if (properties)
          await queue('PostHog group identify failed', () =>
            client.groupIdentify({
              groupType: type,
              groupKey: String(key),
              properties,
            }),
          );
        // Build groups object for capture
        groups = { [type]: key };
      } else skipped(logger, event, 'group', 'group');
    } else skipped(logger, event, 'group', 'group');
  }

  if (fields.length)
    reportCause(
      collector,
      logger,
      { step: stepId('destination', context.id), code: 'mapping' },
      'PostHog got mapped values outside its documented type',
      { event: event.name, error: fields.join(', ') },
      'warn',
    );

  // 3. Capture - unless rule opts out via silent
  if (rule?.silent !== true) {
    const eventName = isString(rule?.name) ? rule.name : event.name;
    const properties = mappedData(context, { object: true }).data ?? {};
    const uuid = event.id ? uuidOf(event.id) : undefined;

    // An event without an id is anonymous: its own distinctId, no person.
    const captureArgs: Parameters<PostHogClient['capture']>[0] = {
      distinctId: distinctId ?? uuid,
      event: eventName,
      properties:
        distinctId === undefined
          ? { ...properties, $process_person_profile: false }
          : properties,
      timestamp: new Date(event.timestamp),
    };
    if (groups) captureArgs.groups = groups;
    if (uuid) captureArgs.uuid = uuid;

    await queue('PostHog capture failed', () => client.capture(captureArgs));
  }
}
