import type {
  Collector,
  Destination,
  Logger,
  Mapping as WalkerOSMapping,
  WalkerOS,
} from '@walkeros/core';
import type {
  Mapping,
  PushFn,
  PushBatchFn,
  Settings,
  RuntimeState,
  SegmentAnalyticsMock,
  SegmentCallback,
  Rule,
} from './types';
import {
  createMappingRoot,
  getMappingValue,
  isObject,
  mappedData,
  type MappedDataContext,
  isString,
  isThenable,
  reportCause,
  stepId,
  StepError,
} from '@walkeros/core';
import { batchOutcome } from '@walkeros/server-core';

/** Segment's limit for one call. */
const MAX_CALL_BYTES = 32 * 1024;

type CallType = 'identify' | 'group' | 'page' | 'screen' | 'track';

/**
 * Hand one call to the SDK. The promise settles once Segment delivered it:
 * the SDK answers through the callback, with the reason when the delivery
 * failed; an injected client may answer with a promise instead. A call the
 * SDK refuses at once (its validation) cannot be sent as it is and fails
 * with missing-input. The promise is marked handled at once, since its
 * event's outcome reads it only after the flush.
 */
function call(
  message: string,
  send: (done: SegmentCallback) => unknown,
): Promise<void> {
  const sent = new Promise<void>((resolve, reject) => {
    const fail = (error: unknown) => reject(failure(message, error));
    let answer: unknown;
    try {
      answer = send((error) =>
        error === undefined || error === null ? resolve() : fail(error),
      );
    } catch (error) {
      reject(new StepError(message, { code: 'missing-input', cause: error }));
      return;
    }
    if (isThenable(answer)) answer.then(() => resolve(), fail);
  });
  sent.catch(() => undefined);
  return sent;
}

/**
 * A failed delivery: `timeout` when the SDK's last request timed out (it
 * aborts a request after `httpRequestTimeout`), `missing-input` for an event
 * the SDK refuses as over 32 KB, else `transport` with the status the SDK
 * names in its reason (`[400] Bad Request`), which decides whether a retry
 * can help.
 */
function failure(message: string, error: unknown): StepError {
  // A DOMException, from another realm in some runtimes: read by its name.
  const name: unknown =
    typeof error === 'object' && error !== null
      ? Reflect.get(error, 'name')
      : undefined;
  if (name === 'AbortError' || name === 'TimeoutError')
    return new StepError(message, { code: 'timeout', cause: error });
  const reason = error instanceof Error ? error.message : String(error);
  if (reason.startsWith('Event exceeds maximum event size'))
    return new StepError(message, { code: 'missing-input', cause: error });
  const status = /^\[(\d{3})\]/.exec(reason)?.[1];
  return new StepError(message, {
    code: 'transport',
    ...(status && { status: Number(status) }),
    cause: error,
  });
}

/**
 * The id Segment deduplicates a call by, across every source of a workspace:
 * the event id for the track call, the event id and the call type for the
 * others, each scoped to the write key, so a resent event is dropped and
 * the calls of one event, or one event sent to two sources, are not.
 */
function messageIdOf(
  event: WalkerOS.Event,
  scope: string,
  type?: string,
): string | undefined {
  if (!event.id) return undefined;
  return [event.id, type, scope].filter(Boolean).join('-');
}

/**
 * Ask the SDK to send what it holds, one flush at a time: the SDK skips a
 * flush that overlaps a running one, which would leave calls waiting for its
 * flush interval.
 */
function flush(settings: Partial<Settings>, sdk: SegmentAnalyticsMock) {
  const flushing = (settings._flushing ?? Promise.resolve()).then(() =>
    sdk.flush(),
  );
  settings._flushing = flushing.catch(() => undefined);
  return flushing;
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
  logger.debug(`Segment skipped ${call}: ${key} resolved to nothing`, {
    event: event.name,
  });
}

/** The settled calls of one event: the first failure, if any. */
async function delivered(calls: Promise<PromiseSettledResult<void>[]>) {
  for (const result of await calls)
    if (result.status === 'rejected') throw result.reason;
}

/**
 * Hand the calls of one event to the SDK (identify, group, page, screen,
 * track) and answer their deliveries. An event without userId or anonymousId
 * cannot be sent and fails with missing-input.
 */
async function enqueue(
  event: WalkerOS.Event,
  rule: Rule | undefined,
  dataContext: MappedDataContext,
  settings: Partial<Settings>,
  sdk: SegmentAnalyticsMock,
  collector: Collector.Instance,
  logger: Logger.Instance,
  ingest: Record<string, unknown> | undefined,
): Promise<Promise<void>[]> {
  const state: RuntimeState = settings._state || {};
  settings._state = state;
  const mappingSettings: Mapping = rule?.settings || {};
  const warned: string[] = [];
  const resolve = async (value: WalkerOSMapping.Data | undefined) =>
    value === undefined
      ? undefined
      : getMappingValue(event, value, { collector });

  // 1. Resolve identity from event
  const userId = resolveValue(await resolve(settings.userId), 'userId', warned);
  const anonymousId = resolveValue(
    await resolve(settings.anonymousId),
    'anonymousId',
    warned,
  );

  if (userId === undefined && anonymousId === undefined)
    throw new StepError('Segment needs a userId or anonymousId for the event', {
      code: 'missing-input',
    });

  // What every call carries: the visitor, the time, routing and context.
  const shared: Record<string, unknown> = {
    timestamp: new Date(event.timestamp || Date.now()),
  };
  if (userId !== undefined) shared.userId = userId;
  if (anonymousId !== undefined) shared.anonymousId = anonymousId;
  if (settings.integrations) shared.integrations = settings.integrations;
  const context = await buildContext(
    event,
    ingest,
    settings,
    mappingSettings,
    collector,
    logger,
    dataContext.id,
  );
  if (context) shared.context = context;
  const params = (type?: string): Record<string, unknown> => {
    const messageId = messageIdOf(event, settings._scope ?? '', type);
    return messageId ? { ...shared, messageId } : { ...shared };
  };
  const step = stepId('destination', dataContext.id);
  const calls: Promise<void>[] = [];

  // One call handed to the SDK, delivered at the flush. A call over 32 KB
  // goes in a request of its own, with one WARN: Segment answers 400 for it,
  // which fails every call of its request.
  const send = async (
    type: CallType,
    params: Record<string, unknown>,
    forget?: () => void,
  ) => {
    const alone =
      Buffer.byteLength(JSON.stringify(params), 'utf8') > MAX_CALL_BYTES;
    if (alone) {
      reportCause(
        collector,
        logger,
        { step, code: 'mapping' },
        'Segment call over 32 KB',
        { event: event.name, error: type },
        'warn',
      );
      await flush(settings, sdk);
    }
    const sent = call(`Segment ${type} failed`, (done) =>
      sdk[type](params, done),
    ).catch((error: unknown) => {
      forget?.();
      throw error;
    });
    sent.catch(() => undefined);
    calls.push(sent);
    if (alone) await flush(settings, sdk);
  };

  // 2. Identify -- rule-level overrides destination-level
  const identifyMapping = mappingSettings.identify ?? settings.identify;
  if (identifyMapping !== undefined) {
    const resolved = await resolve(identifyMapping);
    if (isObject(resolved)) {
      const identify = params('identify');
      // Per-event identify can override userId
      const identifyUserId = resolveValue(resolved.userId, 'userId', warned);
      if (identifyUserId !== undefined) identify.userId = identifyUserId;
      const traits = resolveValue(resolved.traits, 'traits', warned, isObject);
      const forget = remember(state, 'lastIdentity', identify, traits);
      if (forget) await send('identify', identify, forget);
    } else skipped(logger, event, 'identify', 'identify');
  }

  // 3. Group -- rule-level overrides destination-level
  const groupMapping = mappingSettings.group ?? settings.group;
  if (groupMapping !== undefined) {
    const resolved = await resolve(groupMapping);
    const groupId = isObject(resolved)
      ? resolveValue(resolved.groupId, 'groupId', warned)
      : undefined;
    if (isObject(resolved) && groupId !== undefined) {
      const group = { ...params('group'), groupId };
      const traits = resolveValue(resolved.traits, 'traits', warned, isObject);
      const forget = remember(state, 'lastGroup', group, traits);
      if (forget) await send('group', group, forget);
    } else skipped(logger, event, 'group', 'group');
  }

  // 4. Page and screen
  for (const type of ['page', 'screen'] as const) {
    const mapping = mappingSettings[type];
    if (mapping === undefined) continue;
    const view = await viewParams(
      event,
      mapping,
      params(type),
      collector,
      warned,
    );
    if (view) await send(type, view);
    else skipped(logger, event, type, type);
  }

  // 5. Track (unless silent: true)
  if (rule?.silent !== true)
    await send('track', {
      ...params(),
      event: isString(rule?.name) ? rule.name : event.name,
      properties: mappedData(dataContext, { object: true }).data ?? {},
    });

  if (warned.length)
    reportCause(
      collector,
      logger,
      { step, code: 'mapping' },
      'Segment got mapped values outside its documented type',
      { event: event.name, error: [...new Set(warned)].join(', ') },
      'warn',
    );

  return calls;
}

/** The SDK the destination sends through, or a StepError. */
function sdkOf(
  settings: Partial<Settings> | undefined,
  env: { analytics?: SegmentAnalyticsMock } | undefined,
): SegmentAnalyticsMock {
  const sdk = env?.analytics || settings?._analytics;
  if (!settings || !sdk)
    throw new StepError('Segment Analytics not initialized', {
      code: 'not-ready',
    });
  return sdk;
}

/** One event: its calls handed to the SDK, sent, and their deliveries awaited. */
export const push: PushFn = async function (
  event,
  { config, rule, data, collector, env, logger, id, ingest },
) {
  const settings = config.settings ?? {};
  const sdk = sdkOf(config.settings, env);
  const calls = await enqueue(
    event,
    rule,
    { config, rule, data, collector, logger, id },
    settings,
    sdk,
    collector,
    logger,
    ingest,
  );
  if (calls.length) {
    const settled = Promise.allSettled(calls);
    await flush(settings, sdk);
    await delivered(settled);
  }
};

/**
 * A flushed `config.batch` batch: every entry's calls handed to the SDK, one
 * flush, and each entry's own outcome from its deliveries. An entry that
 * cannot be sent fails alone; when nothing landed, the batch throws.
 */
export const pushBatch: PushBatchFn = async function (
  batch,
  { config, collector, env, logger, id },
) {
  const settings = config.settings ?? {};
  const sdk = sdkOf(config.settings, env);
  // Each entry's deliveries, or why its calls could not be handed over.
  const outcomes: Array<{
    settled?: Promise<PromiseSettledResult<void>[]>;
    error?: unknown;
  }> = [];

  for (const entry of batch.entries) {
    try {
      const calls = await enqueue(
        entry.event,
        entry.rule,
        { config, rule: entry.rule, data: entry.data, collector, logger, id },
        settings,
        sdk,
        collector,
        logger,
        entry.ingest,
      );
      outcomes.push({ settled: Promise.allSettled(calls) });
    } catch (error) {
      outcomes.push({ error });
    }
  }

  await flush(settings, sdk);

  const failed: Destination.BatchFailure[] = [];
  for (const [index, { settled, error }] of outcomes.entries()) {
    if (!settled) failed.push({ index, error });
    else
      await delivered(settled).catch((reason: unknown) =>
        failed.push({ index, error: reason }),
      );
  }

  return batchOutcome(batch.entries.length, failed);
};

/**
 * A mapped value as resolved, or undefined when it resolved to nothing. A
 * value outside the type Segment documents for its field is sent as it is
 * and its field named in `warned`.
 */
function resolveValue(
  value: unknown,
  field: string,
  warned: string[],
  fits: (value: unknown) => boolean = isString,
): unknown {
  if (value === undefined || value === null || value === '') return undefined;
  if (!fits(value)) warned.push(field);
  return value;
}

function hashTraits(traits: unknown): string {
  try {
    return JSON.stringify(traits) ?? '';
  } catch {
    return '';
  }
}

/**
 * The calls' context: settings.context with the rule's context merged over
 * it, both resolved against { ingest, event }, and, with settings.consent,
 * the event's consent as Segment's categoryPreferences. A mapped context that
 * is no object is reported and left out.
 */
async function buildContext(
  event: WalkerOS.Event,
  ingest: Record<string, unknown> | undefined,
  settings: Partial<Settings>,
  mappingSettings: Mapping,
  collector: Collector.Instance,
  logger: Logger.Instance,
  id: string,
): Promise<Record<string, unknown> | undefined> {
  const context: Record<string, unknown> = {};
  const consent = consentOf(event, settings);
  if (consent) context.consent = consent;

  const root = createMappingRoot(ingest, event);
  for (const value of [settings.context, mappingSettings.context]) {
    if (value === undefined) continue;
    const resolved = await getMappingValue(root, value, { collector });
    if (isObject(resolved)) Object.assign(context, resolved);
    else if (resolved !== undefined)
      reportCause(
        collector,
        logger,
        { step: stepId('destination', id), code: 'not-sent' },
        'Mapped context is not an object and is not sent',
        { event: event.name },
      );
  }

  return Object.keys(context).length ? context : undefined;
}

/**
 * With settings.consent, every mapped Segment category, true only where the
 * event's consent grants its walkerOS key, as Segment asks of every event.
 */
function consentOf(
  event: WalkerOS.Event,
  settings: Partial<Settings>,
): Record<string, unknown> | undefined {
  const map = settings.consent;
  if (!map || Object.keys(map).length === 0) return undefined;

  const state: Record<string, unknown> = isObject(event.consent)
    ? event.consent
    : {};
  const categoryPreferences: Record<string, boolean> = {};
  for (const [walkerKey, segmentKey] of Object.entries(map))
    categoryPreferences[segmentKey] = state[walkerKey] === true;

  return { categoryPreferences };
}

/** Whether a call repeats the last one of its type, value for value. */
function repeats(
  last: Record<string, unknown> | undefined,
  current: Record<string, unknown>,
): boolean {
  return (
    last !== undefined &&
    Object.entries(current).every(([key, value]) => last[key] === value)
  );
}

/**
 * Remember an identify or group call, unless it repeats the last one of its
 * type: the same visitor (userId and anonymousId), groupId and traits, then
 * it is skipped. Remembered at once, so a batch sends it once; the answer
 * forgets it again, for a failed delivery, so the next event sends it again.
 */
function remember(
  state: RuntimeState,
  key: 'lastIdentity' | 'lastGroup',
  params: Record<string, unknown>,
  traits: unknown,
): (() => void) | undefined {
  const current = {
    userId: params.userId,
    anonymousId: params.anonymousId,
    groupId: params.groupId,
    traitsHash: hashTraits(traits),
  };
  if (repeats(state[key], current)) return undefined;
  if (traits !== undefined) params.traits = traits;
  state[key] = current;
  return () => {
    if (state[key] === current) state[key] = undefined;
  };
}

/**
 * A page or screen call's params: `true` sends the call bare; a mapping that
 * resolves to no object sends none.
 */
async function viewParams(
  event: WalkerOS.Event,
  mapping: WalkerOSMapping.Value | boolean,
  params: Record<string, unknown>,
  collector: Collector.Instance,
  warned: string[],
): Promise<Record<string, unknown> | undefined> {
  if (mapping === true) return params;
  if (mapping === false) return undefined;
  const resolved = await getMappingValue(event, mapping, { collector });
  if (!isObject(resolved)) return undefined;
  for (const field of ['category', 'name']) {
    const value = resolveValue(resolved[field], field, warned);
    if (value !== undefined) params[field] = value;
  }
  const properties = resolveValue(
    resolved.properties,
    'properties',
    warned,
    isObject,
  );
  if (properties !== undefined) params.properties = properties;
  return params;
}
