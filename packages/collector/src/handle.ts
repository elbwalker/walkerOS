import type {
  Collector,
  WalkerOS,
  Destination,
  Elb,
  Hooks,
  Ingest,
  On,
} from '@walkeros/core';
import { Const } from './constants';
import {
  addDestination,
  clearQueuePush,
  markHeldForDrain,
  mergePushResults,
  pushToDestinations,
  settleDestinationDeliveries,
  createPushResult,
} from './destination';
import {
  assign,
  filterValues,
  getSpanId,
  getTraceId,
  InvalidEventError,
  isArray,
  isFunction,
  isNumber,
  isSameType,
  isString,
  reportCause,
  SHUTDOWN_DEADLINE_MS,
  tryCatch,
} from '@walkeros/core';
import { isObject } from '@walkeros/core';
import { processConsent } from './consent';
import { on, onApplyDeferred, startRunRedelivery, enterCascade } from './on';
import type { DestinationDelivery } from './on';
import { reconcilePending } from './pending';
import { destroyAllSteps, flushDestinationBatches } from './shutdown';
import { inTimeRange } from './time';
import type { RunState } from './types/collector';

// Replaced at build time by tsup's `define` (see packages/config/tsup).
declare const __VERSION__: string;

/** What a shutdown keeps for the last report, however long its steps hang. */
const REPORT_RESERVE_MS = 1000;

/**
 * Record a reactive-state mutation: bump the global `stateVersion` and stamp the
 * changed cell's own version. The per-cell stamp lets delivery dedup be per-cell
 * (a subscriber owed two cells at once receives both), while `stateVersion`
 * stays the monotonic tick used by the cascade guard.
 */
function bumpCell(collector: Collector.Instance, type: string): void {
  collector.stateVersion++;
  collector.cellVersion[type] = collector.stateVersion;
}

/**
 * Handles common commands.
 *
 * @param collector The walkerOS collector instance.
 * @param action The action to handle.
 * @param data The data to handle.
 * @returns A promise that resolves with the push result or undefined.
 */
export async function commonHandleCommand(
  collector: Collector.Instance,
  action: string,
  data?: unknown,
): Promise<Elb.PushResult> {
  let result: Elb.PushResult | undefined;
  let onData: unknown;
  let shouldNotify = false;
  // Destination `on()` deliveries this command started and did not wait for.
  const deliveries: DestinationDelivery[] = [];

  // Open the bounded-recursion cascade tracker for the OUTERMOST top-level
  // command. Nested commands emitted by reacting state callbacks find it
  // already open and reuse it; teardown is a no-op for them, so the
  // per-(subscriber, cell-type) counters are scoped to this top-level command
  // and reset when it returns.
  const exitCascade = enterCascade(collector);
  try {
    return await runHandleCommand();
  } finally {
    exitCascade();
  }

  async function runHandleCommand(): Promise<Elb.PushResult> {
    switch (action) {
      case Const.Commands.Config:
        if (isObject(data)) {
          // `merge: false`: a config array (the `next` route) is replaced,
          // never unioned with the previous one.
          assign(collector.config, data as Partial<Collector.Config>, {
            shallow: false,
            merge: false,
          });
          onData = data;
          shouldNotify = true;
        }
        break;

      case Const.Commands.Consent:
        if (isObject(data)) {
          const { update } = processConsent(
            collector,
            data as WalkerOS.Consent,
          );
          bumpCell(collector, Const.Commands.Consent);
          onData = update;
          shouldNotify = true;
        }
        break;

      case Const.Commands.Custom:
        if (isObject(data)) {
          collector.custom = assign(
            collector.custom,
            data as WalkerOS.Properties,
          );
          bumpCell(collector, Const.Commands.Custom);
          onData = data;
          shouldNotify = true;
        }
        break;

      case Const.Commands.Destination:
        if (
          isObject(data) &&
          'code' in data &&
          isObject((data as Destination.Init).code)
        ) {
          result = await addDestination(collector, data as Destination.Init);
        }
        break;

      case Const.Commands.Globals:
        if (isObject(data)) {
          collector.globals = assign(
            collector.globals,
            data as WalkerOS.Properties,
          );
          bumpCell(collector, Const.Commands.Globals);
          onData = data;
          shouldNotify = true;
        }
        break;

      case Const.Commands.Flush: {
        // Deliver every pending destination batch now (a page going away),
        // through the same flush shutdown uses. The collector keeps running.
        const flushed = flushDestinationBatches(collector);
        // The waiting preview rows and event shapes go in the same task, with
        // keepalive so the request outlives the page: a destination's flush can
        // take a round trip, and by then the page may be gone. After the
        // batches started, since a browser refuses what exceeds its 64 KiB of
        // keepalive bodies: rows may be refused, events may not. Never awaited:
        // no flush waits on ingest.
        if (
          typeof __WALKEROS_OBSERVE__ === 'undefined' ||
          __WALKEROS_OBSERVE__ ||
          typeof __WALKEROS_SHAPES__ === 'undefined' ||
          __WALKEROS_SHAPES__
        )
          void collector.reporter?.flush(true);
        result = await flushed;
        break;
      }

      case Const.Commands.Hook:
        if (
          isObject(data) &&
          isString((data as { name?: unknown }).name) &&
          isFunction((data as { fn?: unknown }).fn)
        ) {
          const { name, fn } = data as {
            name: string;
            fn: WalkerOS.AnyFunction;
          };
          collector.hooks[name as keyof Hooks.Functions] = fn;
          onData = data;
          shouldNotify = true;
        }
        break;

      case Const.Commands.On:
        if (isObject(data) && isString((data as { type?: unknown }).type)) {
          const { type, rules } = data as {
            type: On.Types;
            rules: WalkerOS.SingleOrArray<On.Subscription>;
          };
          await on(collector, type, rules);
        }
        break;

      case Const.Commands.Ready:
        shouldNotify = true;
        break;

      case Const.Commands.Run:
        result = await runCollectorDeferred(
          collector,
          data as RunState,
          deliveries,
        );
        shouldNotify = true;
        break;

      case Const.Commands.Session:
        shouldNotify = true;
        break;

      case Const.Commands.Shutdown:
        // The flag guards re-entry: a second command must not re-run
        // destroyAllSteps and double-close writers, destinations, or stores.
        // It also makes every push that enters after the shutdown began
        // answer shutting-down. The first shutdown sets it and runs the full
        // sequence; a second command no-ops.
        // One deadline for the whole sequence, the last report included, so
        // a host's grace period bounds it. The answer names the destinations
        // that lost or may have lost events.
        if (!collector.hasShutdown) {
          collector.hasShutdown = true;
          const deadlineAt = Date.now() + SHUTDOWN_DEADLINE_MS;
          result = await destroyAllSteps(
            collector,
            deadlineAt - REPORT_RESERVE_MS,
          );
          // The last report goes after every destination flushed, so its
          // counters are final; it takes what is left of the deadline, at
          // most its own 3 s.
          if (
            typeof __WALKEROS_OBSERVE__ === 'undefined' ||
            __WALKEROS_OBSERVE__ ||
            typeof __WALKEROS_SHAPES__ === 'undefined' ||
            __WALKEROS_SHAPES__
          )
            await collector.reporter?.stop(deadlineAt);
        }
        break;

      case Const.Commands.User:
        if (isObject(data)) {
          assign(collector.user, data as WalkerOS.User, { shallow: false });
          bumpCell(collector, Const.Commands.User);
          onData = data;
          shouldNotify = true;
        }
        break;

      default:
        collector.logger.warn('unknown command', { command: action });
        return createPushResult({ ok: false });
    }

    // Single notification + flush point for all state-mutation commands
    if (shouldNotify) {
      const applied = await onApplyDeferred(
        collector,
        action as On.Types,
        undefined,
        onData,
      );
      deliveries.push(...applied.deliveries);
      markHeldForDrain(applied.deliveries);
      // Every destination is flushed now. One whose delivery is still running
      // is held, so its events wait for that delivery alone; the settle below
      // pushes them as soon as it is done, without delaying any other
      // destination.
      const flushed = mergePushResults(
        await pushToDestinations(collector),
        await settleDestinationDeliveries(collector, deliveries),
      );
      // `run` is the only command that sets `result` before this point (from
      // runCollector). Overwriting it outright would discard that outcome, so a
      // pre-run event that failed on replay would be invisible: its original
      // caller already got `ok: true` at hold time and there is no other place
      // it can surface. Every other command leaves `result` undefined here, so
      // this merge is a no-op for them.
      if (result && result.ok === false) {
        const failed = { ...(flushed.failed ?? {}), ...(result.failed ?? {}) };
        result = {
          ...flushed,
          ok: false,
          ...(Object.keys(failed).length > 0 ? { failed } : {}),
        };
      } else {
        result = flushed;
      }
    }

    return result || createPushResult({ ok: true });
  }
}

/** Seconds since the collector started: an event's default `timing`. */
function elapsed(collector: Collector.Instance): number {
  return Math.round((Date.now() - collector.timing) / 10) / 100;
}

/**
 * Builds the partial event handed to `createEvent`, injecting the default
 * `timing` (elapsed since the collector started) and the collector `source`
 * meta. Event-provided values override the defaults.
 *
 * @param collector The walkerOS collector instance.
 * @param event The incoming partial event.
 * @returns The partial event with defaults applied.
 */
export function prepareEvent(
  collector: Collector.Instance,
  event: WalkerOS.DeepPartialEvent,
): WalkerOS.PartialEvent {
  return {
    timing: elapsed(collector),
    source: { type: 'collector', schema: '4' },
    ...event,
  } as WalkerOS.PartialEvent;
}

/**
 * Collector state an event is floored with: its globals under the event's
 * own, its user and consent when the event has none.
 */
interface EventFloors {
  globals: WalkerOS.Properties;
  user: WalkerOS.User;
  consent: WalkerOS.Consent;
}

/**
 * Creates a full event from a partial event, floored with the collector's
 * current state (globals, user, consent).
 *
 * @param collector The walkerOS collector instance.
 * @param partialEvent The partial event to transform.
 * @returns The full event.
 */
export function createEvent(
  collector: Collector.Instance,
  partialEvent: WalkerOS.PartialEvent,
  ingest?: Ingest,
): WalkerOS.Event {
  return buildEvent(collector, partialEvent, ingest, {
    globals: collector.globals,
    user: collector.user,
    consent: collector.consent,
  });
}

/**
 * Completes an event that was already created and then edited by a chain
 * (`collector.next`): fills only the fields that are missing, never floors
 * globals, user or consent again, so a step that removed one keeps it
 * removed.
 */
export function completeEvent(
  collector: Collector.Instance,
  event: WalkerOS.DeepPartialEvent,
  ingest?: Ingest,
): WalkerOS.Event {
  return buildEvent(collector, prepareEvent(collector, event), ingest, {
    globals: {},
    user: {},
    consent: {},
  });
}

/**
 * An object with only the values an event can hold; nothing for no object. An
 * empty list counts as an empty object: PHP writes one as the other.
 */
export function usableObject<T extends object>(
  value: T | undefined,
): T | undefined {
  const values =
    isArray(value) && !Object.keys(value).length ? {} : filterValues(value);
  return isObject(values) && isSameType(values, value) ? values : undefined;
}

/**
 * As `usableObject`, for `user`, which lies over the collector's: a key left
 * without a value, here or by the collector's `under` it, stays as `undefined`,
 * or a value the collector gets later would come in its place.
 */
function usableOver(
  value: WalkerOS.User | undefined,
  under: WalkerOS.User = {},
): WalkerOS.User | undefined {
  const values = usableObject(value);
  const removed = Object.keys(under).filter((key) => under[key] === undefined);
  if (value && values)
    for (const key of [...Object.keys(value), ...removed])
      if (!(key in values)) values[key] = undefined;
  return values;
}

function usableList<T>(value: T[] | undefined): T[] | undefined {
  const values = filterValues(value);
  return isArray<T>(values) ? values : undefined;
}

/**
 * Text UTF-8 can carry: a half surrogate becomes the replacement character. A
 * number arrives as sent, whatever the type says.
 */
function usableText(value: string | undefined): string | undefined {
  if (isString(value)) return value.replace(/[\ud800-\udfff]/gu, '\ufffd');
  return Number.isFinite(value) ? value : undefined;
}

/** A number, also one sent as text. */
function usableNumber(value: unknown): number | undefined {
  const number = isString(value) && value.trim() ? Number(value) : value;
  return isNumber(number) && Number.isFinite(number) ? number : undefined;
}

/**
 * A time a store can hold: a `Date` as its milliseconds, text that reads as a
 * time as sent, other text as the number it reads as.
 */
function usableTime(value: number | undefined): number | undefined {
  if (isString(value) && inTimeRange(new Date(value).getTime())) return value;
  const ms = usableNumber(filterValues(value));
  return ms !== undefined && inTimeRange(ms) ? ms : undefined;
}

/**
 * Shape completion shared by `createEvent` and `completeEvent`. A value an
 * event cannot hold is left out, a field that stores read by type is
 * corrected; only a bad name refuses the event.
 */
function buildEvent(
  collector: Collector.Instance,
  partialEvent: WalkerOS.PartialEvent,
  ingest: Ingest | undefined,
  floors: EventFloors,
): WalkerOS.Event {
  // The name arrives from client-controlled input, so its declared type is a
  // claim rather than a guarantee. A wrong-typed value must be rejected here:
  // reaching split() below throws a TypeError, which the push boundary reads as
  // a pipeline fault and answers with a 500 instead of a 400.
  const rawName = partialEvent.name;
  if (typeof rawName !== 'string')
    throw new InvalidEventError(
      rawName === undefined
        ? 'Event name is required'
        : 'Event name is invalid',
    );
  const name = usableText(rawName);
  if (!name) throw new InvalidEventError('Event name is required');

  const [entityValue, actionValue] = name.split(' ');
  if (!entityValue || !actionValue)
    throw new InvalidEventError('Event name is invalid');

  // A value replaced or corrected, one that throws when read included, leaves
  // one WARN naming its field, never the value. A missing or `null` one takes
  // the default without a line, and what an object leaves out has none either.
  const checked = <Field extends keyof WalkerOS.PartialEvent>(
    field: Field,
    usable: (
      value: WalkerOS.PartialEvent[Field],
    ) => WalkerOS.PartialEvent[Field],
    missing: WalkerOS.Event[Field],
  ): WalkerOS.Event[Field] => {
    const sent = partialEvent[field] ?? undefined;
    const value = tryCatch(usable)(sent);
    if (value !== sent && (value === undefined || typeof sent !== 'object'))
      reportCause(
        collector,
        collector.logger,
        { step: 'collector', code: `${field}-corrected` },
        `event ${field} corrected`,
        { event: name },
        'warn',
      );
    return value ?? missing;
  };
  checked('name', usableText, name);

  // Stamp the per-run sequence and trace, but only when absent so forwarded
  // events (web -> api -> server) keep their origin identity. Trace precedence:
  // a payload trace wins; a header-derived ingest trace fills the gap; the
  // run-scoped collector trace is the final fallback.
  const source = checked('source', usableObject, {
    type: 'collector',
    schema: '4',
  });
  const count = source.count ?? (collector.count += 1);
  // Must match journeyFields' trace precedence (observerEmit.ts).
  const trace = source.trace ?? ingest?._meta.trace ?? collector.trace;
  const stampedSource: WalkerOS.Source = { ...source, count };
  if (trace !== undefined) stampedSource.trace = trace;

  // Spread the incoming map so entries from upstream flows survive the crossing
  // and the local flow's release is appended; release thus accumulates across a
  // full-event walkerOS→walkerOS crossing.
  const releaseKey = collector.name ?? source.platform ?? 'default';
  const releaseValue = collector.release ?? __VERSION__;
  stampedSource.release = {
    ...source.release,
    [releaseKey]: releaseValue,
  };

  return {
    name,
    data: checked('data', usableObject, {}),
    context: checked('context', usableObject, {}),
    // The collector's globals (config statics plus `walker globals`) are the
    // floor for every created event; values the event carries win per key.
    // Merged before they are copied, or a list both hold arrives twice.
    globals: checked(
      'globals',
      (own) => usableObject(own) && usableObject(assign(floors.globals, own)),
      usableObject(floors.globals) || {},
    ),
    custom: checked('custom', usableObject, {}),
    user: checked(
      'user',
      (own) => usableOver(own, floors.user),
      usableOver(floors.user) || {},
    ),
    nested: checked('nested', usableList, []),
    // The collector's own state object, by which a delivery knows an event
    // without consent of its own.
    // shortcut: not filtered, so one nested thousands of levels deep fails its
    // own event, filter it when a real sender does this.
    consent: partialEvent.consent ?? floors.consent,
    // A supplied id is preserved: sources and the push wrap mint the span
    // early so pre-enrichment records can carry it.
    id: checked('id', usableText, '') || getSpanId(),
    trigger: checked('trigger', usableText, ''),
    entity: checked('entity', usableText, entityValue),
    action: checked('action', usableText, actionValue),
    timestamp: checked('timestamp', usableTime, Date.now()),
    timing: checked('timing', usableNumber, elapsed(collector)),
    source: stampedSource,
  };
}

/**
 * Enriches a partial event into a full event by applying the collector defaults
 * (`prepareEvent`) and then building the complete event (`createEvent`). This is
 * the single enrichment entry point shared by the production push path and
 * simulation, so both produce identical events.
 *
 * @param collector The walkerOS collector instance.
 * @param event The incoming partial event.
 * @returns The full event.
 */
export function enrichEvent(
  collector: Collector.Instance,
  event: WalkerOS.DeepPartialEvent,
  ingest?: Ingest,
): WalkerOS.Event {
  return createEvent(collector, prepareEvent(collector, event), ingest);
}

/**
 * Runs the collector by setting it to allowed state and processing queued events.
 *
 * @param collector The walkerOS collector instance.
 * @param state Optional state to merge with the collector (user, globals, consent, custom).
 * @returns A promise that resolves with the push result.
 */
export async function runCollector(
  collector: Collector.Instance,
  state?: RunState,
): Promise<Elb.PushResult> {
  const deliveries: DestinationDelivery[] = [];
  const result = await runCollectorDeferred(collector, state, deliveries);
  return mergePushResults(
    result,
    await settleDestinationDeliveries(collector, deliveries),
  );
}

/**
 * `runCollector` without waiting for the destinations' run re-delivery: their
 * deliveries are appended to `deliveries` for the caller to settle after its
 * own flush, so one slow destination handler delays no other destination.
 */
export async function runCollectorDeferred(
  collector: Collector.Instance,
  state: RunState | undefined,
  deliveries: DestinationDelivery[],
): Promise<Elb.PushResult> {
  // Set the collector to allowed state
  collector.allowed = true;

  // Update timing for this run
  collector.timing = Date.now();

  // Each run starts a new trace and resets the per-run emission counter.
  collector.trace = getTraceId();
  collector.count = 0;

  // Update collector state if provided
  if (state) {
    // Update consent if provided
    if (state.consent) {
      collector.consent = assign(collector.consent, state.consent);
      bumpCell(collector, Const.Commands.Consent);
    }

    // Update user if provided
    if (state.user) {
      collector.user = assign(collector.user, state.user);
      bumpCell(collector, Const.Commands.User);
    }

    // Update globals if provided
    if (state.globals) {
      collector.globals = assign(
        collector.config.globalsStatic || {},
        state.globals,
      );
      bumpCell(collector, Const.Commands.Globals);
    }

    // Update custom if provided
    if (state.custom) {
      collector.custom = assign(collector.custom, state.custom);
      bumpCell(collector, Const.Commands.Custom);
    }
  }

  // Reset destination queues
  Object.values(collector.destinations).forEach(clearQueuePush);

  // Reset collector queue for this run
  collector.queue = [];

  // Increase round counter
  collector.round++;

  // Run barrier — activate first, then re-deliver. The collector just became
  // `allowed` and any RunState cells were merged + bumped above, so a step
  // parked on `require` (e.g. a source gated on consent that only arrives via
  // the run state) can now activate. Reconcile BEFORE redeliver so the
  // freshly-started step is in `collector.sources` when redeliver re-broadcasts
  // owed state, and thus receives its consent/user/globals/custom delivery at
  // the barrier rather than missing it.
  await reconcilePending(collector);

  // Run barrier: the collector just became `allowed`. Re-deliver each non-empty
  // recorded state cell to subscribers owed a pre-run deferral (mark <
  // stateVersion) exactly once, so their reactions (e.g. a session source's
  // `session start` push) emit into the now-open, consent-gated pipeline. The
  // per-subscriber high-water mark guarantees exactly-once; this is the narrow
  // path (no require-decrement / queueOn flush). The subsequent `onApply(…,
  // 'run', …)` from commonHandleCommand is a lifecycle broadcast and does not
  // collide with these state re-deliveries.
  const redelivered = await startRunRedelivery(collector);

  // Replay events held while the collector was dormant (FIFO, wall-clock
  // order). Splice first so replayed pushes (now allowed) can never
  // re-enter the buffer, and a second run finds it empty.
  //
  // A replayed event's original caller already got `ok: true` (accepted-and-
  // held), so a later failure has no caller left to report to. The run result
  // is the only place it can surface, and it must: this run already reports
  // failures from the OTHER buffer it flushes below, so staying silent here
  // would make the same command inconsistent across its two buffers.
  let replayOk = true;
  const replayFailed: NonNullable<Elb.PushResult['failed']> = {};
  if (collector.preRunQueue.length) {
    const held = collector.preRunQueue.splice(0);
    collector.logger.debug('replaying pre-run events', { count: held.length });
    for (const { event, options } of held) {
      const replayResult = await collector.push(event, options);
      if (replayResult.ok === false) replayOk = false;
      // Carry per-destination detail when there is any. A push that threw
      // reports `ok: false` with no `failed` map (see push.ts's catch), so the
      // boolean is tracked separately rather than derived from the map.
      if (replayResult.failed) Object.assign(replayFailed, replayResult.failed);
    }
  }

  // Process any queued events now that the collector is allowed
  // Each destination's run re-delivery runs on its own: a destination still
  // receiving it is held and its events wait for it; the others go out now.
  markHeldForDrain(redelivered);
  const result = await pushToDestinations(collector);
  deliveries.push(...redelivered);

  if (replayOk) return result;

  const failed = { ...(result.failed ?? {}), ...replayFailed };
  return {
    ...result,
    ok: false,
    ...(Object.keys(failed).length > 0 ? { failed } : {}),
  };
}
