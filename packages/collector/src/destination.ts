import type {
  Cache,
  Collector,
  WalkerOS,
  Elb,
  Destination,
  FailureReason,
  QueuedReason,
  Transformer,
  Ingest,
  Mapping,
  RespondFn,
} from '@walkeros/core';
import {
  assign,
  createMappingRoot,
  clone,
  compileCache,
  checkCache,
  storeCache,
  createIngest,
  debounce,
  emitStep,
  getId,
  checkConsent,
  getMappingKeyPaths,
  getMappingNoOpMessage,
  getMappingNoOpPaths,
  getRequiredConsent,
  isDefined,
  isFunction,
  isObject,
  processEventMapping,
  reportCause,
  StepError,
  stepId,
  tryCatchAsync,
  useHooks,
} from '@walkeros/core';
import {
  emitDestinationState,
  journeyFields,
  observed,
  observerStepError,
  stepState,
} from './observerEmit';
import {
  initReturnedFalse,
  isTransportFailure,
  recordFailure,
  recordSkip,
  returnedFalse,
} from './outcome';
import {
  BATCH_WAIT,
  CONSENT_WAIT,
  HELD_WAIT,
  breakerState,
  heldState,
} from './destination-outcome-state';
import { compileStepState, runStepState, warnStateOff } from './state';
import {
  beginInitFlush,
  callDestinationOn,
  catchUpDestinationState,
  endInitFlush,
  enterCascade,
  getStateHold,
  isStateDelivery,
  isStateDeliveryInFlight,
  markStateLost,
  owesDestinationState,
} from './on';
import type { DestinationDelivery } from './on';
import { resolveDestinationTimeout, withTimeout } from './timeout';
import {
  checkChainTargets,
  runTransformerChain,
  extractChainProperty,
} from './transformer';
import { getCacheStore } from './cache';
import {
  DEFAULT_QUEUE_MAX,
  logOverflowOnce,
  pushBounded,
  resetOverflowFlag,
  seededQueueMax,
} from './buffers';
import {
  bumpDropped,
  ensureDestStatus,
  buildReportError,
  recordLatency,
} from './report-error';
import { reconcilePending } from './pending';
import { runCollectorNext } from './collector-next';
import { usableObject } from './handle';
import { recordBreaker, releaseBreakerProbe } from './breaker';
import {
  currentMatch,
  failSelection,
  reportRuleNotApplied,
  selectRound,
  selectRules,
  type SelectPass,
} from './selection';
import { countShape } from './shapes';

/** Default upper-bound on entries per batch. Caps unbounded growth under sustained load. */
const DEFAULT_BATCH_SIZE = 1_000;
/** Default upper-bound on batch age in ms. Forces flush even if debounce keeps resetting. */
const DEFAULT_BATCH_AGE = 30_000;

/**
 * Sentinel returned by {@link destinationPush} when an event was enqueued
 * into a batch (not delivered synchronously). The aggregation pass in
 * {@link pushToDestinations} reads this to skip the per-event `count`
 * increment; counters are bumped by the flush callback instead, after
 * `pushBatch` resolves. Per PROD-004 plan Q9: increment on successful
 * flush per entry, not on enqueue.
 */
const BATCHED_RESULT: { batched: true } = Object.freeze({ batched: true });

function isBatchedResult(value: unknown): boolean {
  return value === BATCHED_RESULT;
}

/**
 * Sentinel returned by {@link destinationPush} when a mapping rule with
 * `ignore: true` matched: the event was deliberately not sent (a skip, never
 * `done`).
 */
const IGNORED_RESULT: { ignored: true } = Object.freeze({ ignored: true });

function isIgnoredResult(value: unknown): boolean {
  return value === IGNORED_RESULT;
}

/**
 * Narrows a `pushBatch` return value to a {@link Destination.BatchOutcome}.
 * A destination returning `void` (the historical contract) yields whole-batch
 * semantics and never enters the partial-failure path.
 */
function isBatchOutcome(value: unknown): value is Destination.BatchOutcome {
  return (
    isObject(value) && Array.isArray((value as { failed?: unknown }).failed)
  );
}

/**
 * Reserved buffer key for the destination-wide default batch created by
 * `config.batch`. A produced mappingKey is `"<entity> <action>"` with both
 * segments guaranteed non-empty (getMappingEvent returns no key when either
 * is empty, packages/core/src/mapping.ts:24-25), so no event-derived key can
 * begin with a space. The leading space here therefore never collides with a
 * rule buffer or the `'* *'` fallback.
 */
const BATCH_ALL_KEY = ' batch-all';

/**
 * Normalize a batch config value to the canonical `{ wait?, size?, age? }`
 * shape. A bare number is treated as `wait` (legacy form). `undefined`
 * normalizes to an empty object so callers can chain `??` lookups.
 */
function normalizeBatchOptions(
  value: number | Destination.BatchOptions | undefined,
): { wait?: number; size?: number; age?: number } {
  if (value === undefined) return {};
  if (typeof value === 'number') return { wait: value };
  return { wait: value.wait, size: value.size, age: value.age };
}

/**
 * Adds a new destination to the collector.
 *
 * @param collector - The walkerOS collector instance.
 * @param data - The destination's init data.
 * @returns The result of the push operation.
 */
export async function addDestination(
  collector: Collector.Instance,
  data: Destination.Init,
): Promise<Elb.PushResult> {
  const {
    code,
    config: dataConfig = {},
    env = {},
    before,
    next,
    cache,
    state,
  } = data;

  // Validate that code has a push method
  if (!isFunction(code.push)) {
    return createPushResult({
      ok: false,
      failed: {
        invalid: {
          type: 'invalid',
          error: 'Destination code must have a push method',
        },
      },
    });
  }

  // Code defaults sit under the caller's config, the same merge
  // registerDestination applies, so a runtime destination keeps defaults such
  // as a code-level `batch` and the require check below sees them too.
  const baseConfig = { ...code.config, ...(dataConfig || { init: false }) };
  // Merge before, next, and cache into config if provided at root level
  let config = before ? { ...baseConfig, before } : { ...baseConfig };
  if (next) config = { ...config, next };
  if (cache) config = { ...config, cache };
  if (state !== undefined && config.state === undefined)
    config = { ...config, state };

  let id = config.id; // Use given id
  if (!id) {
    // Generate a new id if none was given (lowercase alpha only for readability)
    do {
      id = getId(5, 'abcdefghijklmnopqrstuvwxyz');
    } while (collector.destinations[id] || collector.pending.destinations[id]);
  }

  warnStateOff(collector, stepId('destination', id), config.state);

  // Honor `require`: a runtime destination with a require gate must wait for the
  // collector's current state to satisfy it, exactly like a startup destination
  // (initDestinations). Without this, addDestination registered + pushed
  // regardless of require. Route it through pending + reconcile: reconcile
  // activates it immediately if current state already satisfies it, otherwise it
  // stays pending until a later state change/run reconcile.
  if (config.require?.length) {
    // Store the raw Init def (before/next/cache/state at root) exactly as
    // initDestinations does; registerDestination folds the chain props on
    // activation. The map key carries the resolved id.
    collector.pending.destinations[id] = data;
    await reconcilePending(collector);
    const activated = collector.destinations[id];
    if (activated) {
      return pushToDestinations(collector, undefined, {}, { [id]: activated });
    }
    return createPushResult({ ok: true });
  }

  const destination: Destination.Instance = {
    ...code,
    config,
    env: mergeEnvironments(code.env, env),
  };
  checkDestinationRegistration(collector, id, destination, true);

  // Add the destination
  collector.destinations[id] = destination;

  // Process previous events if not disabled
  if (destination.config.queue !== false)
    destination.queuePush = collector.queue.map((event) => ({ event }));

  // A runtime destination catches up on state recorded before it existed, the
  // same way a pending destination does on activation, so its on() runs
  // before the replayed events are pushed.
  await catchUpDestinationState(collector, destination, id);

  return pushToDestinations(collector, undefined, {}, { [id]: destination });
}

/**
 * Mark the started destination deliveries whose destination is held right
 * now, just before a flush: that flush parks their events.
 */
export function markHeldForDrain(deliveries: DestinationDelivery[]): void {
  for (const delivery of deliveries)
    if (getStateHold(delivery.destination)) delivery.drain = true;
}

/**
 * Wait for started destination deliveries, each on its own: as soon as one
 * settles and its destination is no longer held, the events parked for it
 * during the flush are pushed to that destination alone. A slow delivery
 * delays only its own destination. A FatalError from a delivery propagates.
 * Returns the result of every such push.
 */
export async function settleDestinationDeliveries(
  collector: Collector.Instance,
  deliveries: DestinationDelivery[],
): Promise<Elb.PushResult[]> {
  const drained = await Promise.all(
    deliveries.map(async ({ id, destination, done, drain }) => {
      await done;
      if (
        drain &&
        collector.allowed &&
        !getStateHold(destination) &&
        destination.queuePush?.length &&
        collector.destinations[id] === destination
      )
        return pushToDestinations(
          collector,
          undefined,
          {},
          { [id]: destination },
        );
      return undefined;
    }),
  );
  return drained.filter(isDefined);
}

/**
 * Fold push results into one, worst first: `ok` only if every result is ok,
 * a destination failed in any of them is failed, otherwise a destination's
 * latest outcome wins (a destination queued in a flush and done after its
 * drain is done). A `reason` and an `error` from any result survive. The one
 * merge for a command's drains and for every fan-out (source `before`,
 * source `next`, `collector.next`).
 */
export function mergePushResults(
  base: Elb.PushResult,
  others: Elb.PushResult[],
): Elb.PushResult {
  if (!others.length) return base;
  const done = { ...(base.done ?? {}) };
  const queued = { ...(base.queued ?? {}) };
  const failed = { ...(base.failed ?? {}) };
  let reason = base.reason;
  let error = base.error;
  for (const other of others) {
    for (const [id, ref] of Object.entries(other.done ?? {})) {
      if (failed[id]) continue;
      done[id] = ref;
      delete queued[id];
    }
    for (const [id, ref] of Object.entries(other.failed ?? {})) {
      failed[id] = ref;
      delete done[id];
      delete queued[id];
    }
    for (const [id, ref] of Object.entries(other.queued ?? {})) {
      if (!failed[id]) queued[id] = ref;
    }
    reason = reason ?? other.reason;
    error = error ?? other.error;
  }
  const merged: Elb.PushResult = {
    ...base,
    ok: base.ok && others.every((other) => other.ok),
  };
  delete merged.done;
  delete merged.queued;
  delete merged.failed;
  delete merged.reason;
  delete merged.error;
  if (Object.keys(done).length) merged.done = done;
  if (Object.keys(queued).length) merged.queued = queued;
  if (Object.keys(failed).length) merged.failed = failed;
  if (reason) merged.reason = reason;
  if (error !== undefined) merged.error = error;
  return merged;
}

/**
 * The push result of a chain whose transformer failed: `ok: false`, the
 * reason, and an error naming the transformer.
 */
export function chainFailureResult(
  failure: Transformer.ChainFailure,
): Elb.PushResult {
  return createPushResult({
    ok: false,
    reason: failure.reason,
    error: `Transformer "${failure.by}" failed: ${failure.reason.message}`,
  });
}

/**
 * Pushes an event to all or a subset of destinations.
 *
 * A completed event first runs the collector's own chain
 * (`collector.config.next`), once, and every copy it hands back is delivered.
 * A flush call (no event) delivers what the destinations have queued and
 * never runs the chain: queued events are already post-chain.
 *
 * @param collector - The walkerOS collector instance.
 * @param event - The event to push.
 * @param meta - Optional metadata with id and ingest.
 * @param destinations - The destinations to push to.
 * @returns The result of the push operation.
 */
export async function pushToDestinations(
  collector: Collector.Instance,
  event?: WalkerOS.Event,
  meta: {
    id?: string;
    ingest?: Ingest;
    respond?: RespondFn;
  } = {},
  destinations?: Collector.Destinations,
): Promise<Elb.PushResult> {
  // Check if collector is allowed to push
  if (!collector.allowed) return createPushResult({ ok: false });

  if (!event)
    return deliverToDestinations(collector, undefined, meta, destinations);

  // Decided as the event arrives, before collector.next: a step that copies
  // the event (a fork, a policy, validate) or a `walker consent` meanwhile
  // must not turn the collector's floor into own consent.
  const floored = event.consent === collector.consent;
  const next = await runCollectorNext(collector, event, meta);
  const failure = next.failure ? chainFailureResult(next.failure) : undefined;
  if (next.copies.length === 0)
    return (
      failure ??
      createPushResult({
        ok: true,
        ...(next.dropped ? { dropped: true } : {}),
      })
    );

  // Each copy is delivered in order, as its own event with its own ingest,
  // and every copy's outcome is reported (merged worst first).
  const results: Elb.PushResult[] = [];
  for (const copy of next.copies) {
    results.push(
      await deliverToDestinations(
        collector,
        copy.event,
        { id: meta.id, ingest: copy.ingest, respond: next.respond, floored },
        destinations,
      ),
    );
  }
  const [first, ...rest] = results;
  return mergePushResults(first, failure ? [...rest, failure] : rest);
}

/**
 * What became of one event of a delivery pass at one destination. A before
 * chain may fan the event out, so `count` and a failure's `delivered` say how
 * many of its children the destination received.
 */
type EntryOutcome =
  | { kind: 'delivered'; count: number; response?: unknown }
  | { kind: 'batched' }
  | {
      kind: 'failed';
      reason: FailureReason;
      error: unknown;
      delivered?: number;
    }
  | { kind: 'queued'; reason: QueuedReason }
  | { kind: 'skipped' };

/**
 * Pushes that queued behind a running init wait here for their own events'
 * outcome; the pass that runs the init (or the next pass to take the
 * events) settles them, so each push answers what became of its own events.
 */
const waiting = new WeakMap<
  Destination.Queued,
  (outcome: EntryOutcome) => void
>();

/**
 * Entries judged by the state they were admitted with, never by a later
 * collector state: queue entries whose event came with its producer's
 * consent, so one person's grant never releases another person's event, and
 * batch entries of those and of held events.
 */
const ownConsent = new WeakSet<Destination.Queued | Destination.BatchEntry>();

/** Settle the pushes waiting for these entries, if any. */
function settle(entries: Destination.Queued[], outcome: EntryOutcome): void {
  for (const entry of entries) {
    const resolve = waiting.get(entry);
    if (!resolve) continue;
    waiting.delete(entry);
    resolve(outcome);
  }
}

/**
 * After a pass: the entries still waiting in a destination's queue (held
 * after its init, or waiting for consent) answer as waiting. Not while an
 * init of the destination runs: its pass settles them.
 */
function settleWaiting(destination: Destination.Instance): void {
  if (initsRunning.has(destination) || initCallers.has(destination)) return;
  settleQueued(destination.queuePush || []);
}

/**
 * Passes awaiting `destinationInit`, per destination. `destinationInit`
 * drops its running mark one turn before its caller resumes and takes the
 * entries queued behind the init; this mark lasts until the caller resumes
 * (released in the caller's own `finally`, which runs in that resumption,
 * before the synchronous take), so no other pass answers those entries
 * early in between.
 */
const initCallers = new WeakMap<Destination.Instance, number>();

function beginInitCall(destination: Destination.Instance): void {
  initCallers.set(destination, (initCallers.get(destination) ?? 0) + 1);
}

function endInitCall(destination: Destination.Instance): void {
  const count = (initCallers.get(destination) ?? 1) - 1;
  if (count > 0) initCallers.set(destination, count);
  else initCallers.delete(destination);
}

/** The pushes waiting for these queue entries answer that they wait. */
function settleQueued(entries: Destination.Queued[]): void {
  for (const entry of entries)
    settle([entry], {
      kind: 'queued',
      reason: entry.reason === 'consent' ? CONSENT_WAIT : HELD_WAIT,
    });
}

/**
 * Empty a destination's queue (a new run): the pushes still waiting for
 * one of its entries answer that it was waiting.
 */
export function clearQueuePush(destination: Destination.Instance): void {
  settleQueued(destination.queuePush || []);
  destination.queuePush = [];
}

/** What one destination did with one delivery pass. */
interface DestinationOutcome {
  id: string;
  destination: Destination.Instance;
  /** Nothing to report for this destination (disabled, nothing to send). */
  skipped?: true;
  /** Why its events wait. */
  queued?: QueuedReason;
  /** Why it failed; the failure is recorded already. */
  failed?: FailureReason;
  error?: unknown;
  response?: unknown;
  totalDuration?: number;
  /** Events delivered synchronously, each child of a before-chain fan-out. */
  delivered?: number;
  /** Events that entered a batch window. */
  batched?: number;
}

/** A pass's outcome from its events' outcomes (failed, then delivered, then waiting). */
function passOutcome(
  id: string,
  destination: Destination.Instance,
  outcomes: EntryOutcome[],
  totalDuration = 0,
): DestinationOutcome {
  let failed: { reason: FailureReason; error: unknown } | undefined;
  let queued: QueuedReason | undefined;
  let delivered = 0;
  let batched = 0;
  let response: unknown;
  for (const outcome of outcomes) {
    if (outcome.kind === 'failed') {
      failed = failed ?? outcome;
      delivered += outcome.delivered ?? 0;
    } else if (outcome.kind === 'delivered') {
      delivered += outcome.count;
      if (outcome.response !== undefined) response = outcome.response;
    } else if (outcome.kind === 'batched') batched++;
    else if (outcome.kind === 'queued') queued = queued ?? outcome.reason;
  }
  return {
    id,
    destination,
    totalDuration,
    delivered,
    batched,
    response,
    ...(failed ? { failed: failed.reason, error: failed.error } : {}),
    ...(queued ? { queued } : {}),
  };
}

/**
 * Delivers one event (or, without one, the queued events only) to all or a
 * subset of destinations. Module-private: every caller goes through
 * `pushToDestinations`, so `collector.next` runs exactly once per event.
 *
 * Per destination and pass, one state (O3): ready (`done`), waiting
 * (`queued` with reason `consent`, `batch` or `held`), blocked (`failed`
 * with a reason, through the one outcome sink). Consent is decided first:
 * a consent-denied event never reaches a failure path.
 */
async function deliverToDestinations(
  collector: Collector.Instance,
  event: WalkerOS.Event | undefined,
  meta: {
    id?: string;
    ingest?: Ingest;
    respond?: RespondFn;
    floored?: boolean;
  },
  destinations?: Collector.Destinations,
): Promise<Elb.PushResult> {
  const { user } = collector;

  // Add event to the collector queue (bounded; FIFO drop-oldest on overflow).
  // The replay buffer only feeds destinations added later, so an eviction
  // loses nothing for a present destination: INFO.
  if (event) {
    const queueMax = seededQueueMax(collector.config.queueMax);
    const result = pushBounded(collector.queue, event, { max: queueMax });
    if (result.dropped > 0) {
      const droppedCount = bumpDropped(
        collector.status,
        stepId('collector'),
        'queue',
        result.dropped,
      );
      logOverflowOnce(
        collector.queue,
        collector.logger,
        'info',
        'collector.queue overflow; oldest events dropped',
        {
          buffer: 'queue',
          cap: queueMax,
          droppedCount,
        },
      );
    } else if (collector.queue.length < queueMax) {
      resetOverflowFlag(collector.queue);
    }
    collector.status.in++;
    if (
      typeof __WALKEROS_OBSERVE__ === 'undefined' ||
      __WALKEROS_OBSERVE__ ||
      typeof __WALKEROS_SHAPES__ === 'undefined' ||
      __WALKEROS_SHAPES__
    )
      countShape(
        collector,
        'collector',
        event,
        event.name,
        // A floored event carries the collector's consent as it was then.
        meta.floored ? {} : collector.consent,
      );
  }

  // Use given destinations or use internal destinations
  if (!destinations) destinations = collector.destinations;

  // Tests and partially initialized collectors may leave `transformers`
  // unset; routes then resolve against an empty set.
  const transformers: Transformer.Transformers = collector.transformers || {};

  const passes = Object.entries(destinations || {});
  let results: DestinationOutcome[];
  // Per destination: the failed selection of this push's own event.
  const arrivalFailures = new Map<
    string,
    { reason: FailureReason; error: unknown }
  >();
  try {
    results = await Promise.all(
      // Process all destinations in parallel
      passes.map(async ([id, destination]): Promise<DestinationOutcome> => {
        // Disabled destinations are completely skipped — no queuing, no init, no processing
        if (destination.config.disabled) {
          return { id, destination, skipped: true };
        }

        // Canonical id: the breaker gate, the failure/success accounting, and
        // any aggregation MUST all key on the SAME id. A destination whose
        // runtime `config.id` differs from its map key would otherwise touch
        // two different breaker entries (gate vs accounting), so failures
        // never accumulate against the entry the gate inspects and the
        // breaker never opens. Resolve once here and thread it through.
        const canonicalId = destination.config.id || id;

        // Probe settle. When the breaker gate below admitted a half-open
        // probe, EVERY later path must settle it: record an outcome (the
        // event reached the transport, `recordBreaker`) or release the probe
        // (it never did). Otherwise `probing` stays true and the breaker
        // deadlocks half-open. A no-op unless half-open and probing.
        const releaseProbeSlot = () =>
          releaseBreakerProbe(collector, destination, id);

        const queueMax = destination.config.queueMax ?? DEFAULT_QUEUE_MAX;
        const queueStep = stepId('destination', canonicalId);
        const destLogger = collector.logger.scope(
          destination.type || 'unknown',
        );

        // One bounded queue, two kinds of waiting entries. A consent wait is
        // a documented bound: when the queue is full the oldest consent wait
        // is evicted (`status.dropped`, DEBUG once: unmet consent is never
        // above DEBUG), and a new consent wait meeting a queue of held events
        // only is the one dropped. A held event is a delivery promise: it
        // evicts the oldest consent wait, and with none left it is refused
        // (returned, to fail with `queue-full`). Entries keep their identity;
        // only their reason is set. The once-flag is keyed on the destination:
        // its queue array is replaced on every pass.
        const enqueue = (
          entries: Destination.Queued[],
          reason: 'consent' | 'held',
        ): Destination.Queued[] => {
          const refused: Destination.Queued[] = [];
          if (!entries.length) return refused;
          if (!destination.queuePush) destination.queuePush = [];
          const queuePush = destination.queuePush;
          let evicted = 0;
          for (const entry of entries) {
            entry.reason = reason;
            if (queuePush.length >= queueMax) {
              const oldest = queuePush.findIndex(
                (queued) => queued.reason === 'consent',
              );
              // A push waiting for an evicted or dropped consent wait
              // answers it waited for consent, as at its push.
              if (oldest !== -1) {
                settle(queuePush.splice(oldest, 1), {
                  kind: 'queued',
                  reason: CONSENT_WAIT,
                });
                evicted++;
              } else if (reason === 'consent') {
                settle([entry], { kind: 'queued', reason: CONSENT_WAIT });
                evicted++;
                continue;
              } else {
                refused.push(entry);
                continue;
              }
            }
            queuePush.push(entry);
          }
          if (evicted > 0) {
            ensureDestStatus(collector, canonicalId);
            const droppedCount = bumpDropped(
              collector.status,
              queueStep,
              'queue',
              evicted,
            );
            logOverflowOnce(
              destination,
              destLogger,
              'debug',
              'destination.queuePush overflow; oldest consent-waiting events dropped',
              {
                buffer: 'queuePush',
                destination: canonicalId,
                cap: queueMax,
                droppedCount,
              },
            );
          } else if (queuePush.length < queueMax) {
            resetOverflowFlag(destination);
          }
          return refused;
        };
        const requeue = (entries: Destination.Queued[]) =>
          void enqueue(entries, 'consent');
        const requeueHeld = (entries: Destination.Queued[]) =>
          enqueue(entries, 'held');

        // The entries pushes queued behind a running init (they wait for
        // their outcome), taken out of the queue in push order.
        const takeWaiting = () => {
          const queuePush = destination.queuePush || [];
          destination.queuePush = queuePush.filter(
            (queued) => !waiting.has(queued),
          );
          return queuePush.filter((queued) => waiting.has(queued));
        };

        // Hold entries in the destination's own queue; those the full queue
        // refuses fail with `queue-full` through the one outcome sink.
        const holdOrRefuse = (
          entries: Destination.Queued[],
        ): DestinationOutcome => {
          const refused = requeueHeld(entries);
          if (!refused.length) return { id, destination, queued: HELD_WAIT };
          const error = new StepError(
            `destination.queuePush full (queueMax ${queueMax}) while the destination is held: newest event refused`,
            { code: 'queue-full' },
          );
          const failed = recordFailure(
            collector,
            destination,
            id,
            refused.map((entry) => entry.event),
            error,
          );
          settle(refused, { kind: 'failed', reason: failed, error });
          return { id, destination, failed, error };
        };

        // A queued entry goes out with the collector's current consent (full
        // replace: stale consent must not persist); the entry keeps its
        // identity, the event inside is copied. An entry with its producer's
        // consent keeps the state it was admitted with. An entry a push is
        // waiting for, and a held entry, was admitted with its own event
        // consent and keeps it: on a server the collector's consent is usually
        // empty, and replacing it would deny an event whose consent was
        // granted.
        const refresh = (entry: Destination.Queued) => {
          if (
            !waiting.has(entry) &&
            entry.reason !== 'held' &&
            !ownConsent.has(entry)
          )
            entry.event = { ...entry.event, consent: collector.consent };
          return entry;
        };

        // This push's own event, wrapped once: selected before it enters any
        // queue, then held, admitted or drained with its match. An event
        // whose consent is the collector's own state (the floor `createEvent`
        // gives an event pushed without consent; `meta.floored`, decided in
        // pushToDestinations) follows the collector; one
        // whose producer gave it consent carries, from here on, the state it
        // is admitted with: its own consent over the collector's.
        const selectingWith = collector.consent;
        const floored = !!meta.floored;
        const arriving: Destination.Queued | undefined = event
          ? { event: clone(event) }
          : undefined;
        if (arriving && !floored) {
          arriving.event.consent = {
            ...selectingWith,
            ...arriving.event.consent,
          };
          ownConsent.add(arriving);
        }
        const pass: SelectPass = {
          collector,
          destination,
          id,
          failed: new Set(),
          // The push waiting for a failed entry answers with the failure;
          // this push's own event answers through the fold after the passes.
          onFailed: (entry, reason, error) => {
            settle([entry], { kind: 'failed', reason, error });
            if (entry === arriving) arrivalFailures.set(id, { reason, error });
          },
        };
        // The arriving entry until its selection fails (at entry, or in a
        // later round that admits it).
        const live = (): Destination.Queued | undefined =>
          arriving && !pass.failed.has(arriving) ? arriving : undefined;
        // The queue as a selection round reads it: refreshed, so each entry
        // is admitted with the consent it is drained with.
        const queuedNow = (): Destination.Queued[] =>
          (destination.queuePush || []).map(refresh);

        // Per-event consent gate: granted events keep only their granted
        // states and are delivered; denied events emit a skip state so
        // observers see the gate decision, and wait (or, under
        // `consentDenied: 'skip'`, are skipped and counted). The collector
        // state is read at call time: this closure awaits, and a consent
        // command can run in between.
        const consentDenied = collector.config.consentDenied ?? 'queue';
        const destIngest: Ingest = meta.ingest
          ? {
              ...meta.ingest,
              _meta: {
                ...meta.ingest._meta,
                path: [...meta.ingest._meta.path],
              },
            }
          : createIngest('unknown');
        // The rule each allowed entry was admitted with: the rule whose
        // consent the gate checked is the rule delivered.
        const admitted = new Map<Destination.Queued, Mapping.Result>();
        const admit = (queue: Destination.Queued[]) => {
          const consent = collector.consent;
          const allowed: Destination.Queued[] = [];
          const denied: Destination.Queued[] = [];
          for (const entry of queue) {
            if (pass.failed.has(entry)) continue;
            const queuedEvent = entry.event;
            const result = currentMatch(entry, destination.config);
            // The current collector state, or the state an entry with its
            // producer's consent was admitted with, alone.
            const judgedBy = ownConsent.has(entry)
              ? queuedEvent.consent
              : consent;
            // Every entry must hold: the destination's consent, then its rule's.
            const check = checkConsent(
              getRequiredConsent(destination.config, result?.eventMapping),
              judgedBy,
              queuedEvent.consent, // Individual event state
            );

            if ('granted' in check) {
              // Unreachable: a selection round ran in this turn for every
              // entry the destination admits. Never delivered unselected,
              // never silent.
              if (result === undefined) {
                failSelection(
                  pass,
                  entry,
                  false,
                  new StepError('rule not selected before admission', {
                    code: 'mapping',
                  }),
                );
                continue;
              }
              queuedEvent.consent = check.granted; // Save granted consent states only
              admitted.set(entry, result);
              allowed.push(entry);
              continue;
            }
            const { unmet } = check;

            emitDestinationState(
              collector,
              id,
              'skip',
              queuedEvent,
              destIngest,
              (state) => {
                state.skipReason = 'consent';
                if (judgedBy) state.consent = { ...judgedBy };
                state.meta = { required: { ...unmet } };
                // A rule's own consent names its rule; a destination's own denial carries no mappingKey.
                if (result?.mappingKey && unmet !== destination.config.consent)
                  state.mappingKey = result.mappingKey;
              },
            );

            if (consentDenied === 'skip') {
              recordSkip(collector, destination, id, queuedEvent, 'consent');
              settle([entry], { kind: 'skipped' });
            } else denied.push(entry);
          }
          return { allowed, denied };
        };

        // A held destination retries its owed state before its push, so a
        // handler that failed once and would settle now recovers without
        // waiting for another state command. Rate-limited by the hold's own
        // age to one attempt per timeout window, and never while a state
        // delivery to it is running: a permanently hung handler costs one
        // bounded wait per window, never one per event. The retry is inside
        // this destination's own closure, so siblings are untouched.
        // An initialized destination that is not held but owes state (a cell
        // merged at `walker run` before the run's re-delivery reached it)
        // receives that state before this push, the same way a held one
        // retries, but without waiting for a window.
        if (
          destination.on &&
          destination.config.init &&
          !getStateHold(destination) &&
          !isStateDeliveryInFlight(destination) &&
          owesDestinationState(collector, destination)
        )
          await catchUpDestinationState(collector, destination, id);

        const timeout = resolveDestinationTimeout(destination.config.timeout);
        const hold = getStateHold(destination);
        if (
          hold &&
          !isStateDeliveryInFlight(destination) &&
          Date.now() - hold.since >= timeout
        )
          await catchUpDestinationState(collector, destination, id);

        // The arriving entry as a round or the gate reads it: a consent
        // command that ran since this push started applies to a floored
        // event, as to the events in hand after init.
        const arrivalNow = (): Destination.Queued | undefined => {
          const arrival = live();
          return arrival && floored && collector.consent !== selectingWith
            ? refresh(arrival)
            : arrival;
        };

        // The arriving event is selected before it enters any queue, without
        // the guard, so pushes stay concurrent. Right before the hold check:
        // an event this selection skipped (its consent denied) is admitted in
        // the same turn, with the same consent.
        for (
          let w = arriving && selectRules(pass, [], false, arrivalNow());
          w;
          w = selectRules(pass, [], false, arrivalNow())
        )
          await w;

        // State hold: a state delivery to this destination is running or did
        // not settle. Consent first: a denied event waits for consent as
        // anywhere else. A granted one is held in the destination's own queue
        // for one retry window (`queued`, reason `held`; a waiting state, no
        // observer record until its `out` or `error`); once the hold outlasts
        // that window the destination is blocked: the event and the held ones
        // before it fail (`blocked`) until a retry succeeds.
        const holdOutcome = (): DestinationOutcome | undefined => {
          const held = heldState(destination, timeout);
          if (held.state === 'ready') return undefined;
          const arrival = arrivalNow();
          if (!arrival) return { id, destination, skipped: true };
          const { allowed, denied } = admit([arrival]);
          requeue(denied);
          if (!allowed.length)
            return denied.length
              ? { id, destination, queued: CONSENT_WAIT }
              : { id, destination, skipped: true };

          if (held.state === 'blocked') {
            const heldBefore = (destination.queuePush || []).filter(
              (queued) => queued.reason === 'held',
            );
            destination.queuePush = (destination.queuePush || []).filter(
              (queued) => queued.reason !== 'held',
            );
            const error = held.error;
            const failed = recordFailure(
              collector,
              destination,
              id,
              [...heldBefore, ...allowed].map((entry) => entry.event),
              error,
            );
            settle(heldBefore, { kind: 'failed', reason: failed, error });
            return { id, destination, failed, error };
          }

          return holdOrRefuse(allowed);
        };
        const onHold = holdOutcome();
        if (onHold) return onHold;

        // Queued entries are selected in place, behind the destination's
        // selection guard; the drain follows in the same turn as the last
        // round. A round that awaited may have let a state hold start.
        let waited = false;
        for (
          let w = selectRound(pass, queuedNow, true, arrivalNow());
          w;
          w = selectRound(pass, queuedNow, true, arrivalNow())
        ) {
          waited = true;
          await w;
        }
        const heldAfter = waited ? holdOutcome() : undefined;
        if (heldAfter) return heldAfter;

        // Queued events, refreshed (full replace: stale consent must not
        // persist). Each entry keeps its identity; the event inside is copied.
        // User merge happens for all events below.
        let currentQueue: Destination.Queued[] = (
          destination.queuePush || []
        ).map(refresh);
        destination.queuePush = [];

        // The current event: its entry from the selection above, with its match.
        const arrival = arrivalNow();
        if (arrival) currentQueue.push(arrival);

        // If no events and no queued on events, skip this destination
        if (!currentQueue.length && !destination.queueOn?.length) {
          return { id, destination, skipped: true };
        }

        // If only on events are queued (no push events), still init to flush
        // queueOn. An init that throws here loses no event: it is reported
        // through the outcome sink with none.
        if (!currentQueue.length && destination.queueOn?.length) {
          // Consent gate (sole-gate invariant): this branch would init the
          // destination purely to flush queued on() events, but there is no
          // push event whose individual consent could apply, so collector
          // consent is the complete basis. Never init a consent-gated
          // destination while its required consent is denied. Self-heals:
          // handle.ts runs pushToDestinations after every state command, so
          // the grant command re-enters here with consent satisfied and inits
          // then.
          if (
            'unmet' in
            checkConsent(
              getRequiredConsent(destination.config),
              collector.consent,
            )
          ) {
            return { id, destination, skipped: true };
          }
          let isInitialized = false;
          beginInitCall(destination);
          try {
            isInitialized = await destinationInit(
              collector,
              destination,
              id,
              true,
            );
          } catch (err) {
            // Events queued behind this init fail with it, rather than
            // waiting for a next push that may never come.
            const behind = takeWaiting();
            const reason = recordFailure(
              collector,
              destination,
              id,
              behind.map((entry) => entry.event),
              err,
              { message: 'destination init failed' },
            );
            settle(behind, { kind: 'failed', reason, error: err });
          } finally {
            // From here to the take below runs without a turn, except while a
            // selection round awaits: a pass holds the selection guard then,
            // and every other pass of this destination waits at its own drain
            // round until the holder drained, so only the hold and disabled
            // returns answer queued entries in between.
            endInitCall(destination);
          }
          // The flush held the destination: there are no events of this call
          // to requeue, and any parked by a concurrent push stay queued.
          if (getStateHold(destination)) {
            return { id, destination, skipped: true };
          }
          if (!isInitialized || !destination.queuePush?.length)
            return { id, destination, skipped: true };
          // Events parked by a concurrent push while the flush was running
          // are selected in place, then go out with this call, through the
          // consent gate below.
          let waitedAfterInit = false;
          for (
            let w = selectRound(pass, queuedNow, true);
            w;
            w = selectRound(pass, queuedNow, true)
          ) {
            waitedAfterInit = true;
            await w;
          }
          if (waitedAfterInit && getStateHold(destination))
            return { id, destination, skipped: true };
          currentQueue = (destination.queuePush || []).map(refresh);
          destination.queuePush = [];
        }

        const admittedWith = collector.consent;
        const rulesAtAdmission = destination.config.mapping;
        const { allowed: allowedEvents, denied: deniedEvents } =
          admit(currentQueue);

        // Denied events wait for consent in the destination's own queue.
        requeue(deniedEvents);

        // Execution shall not pass if no events are allowed
        if (!allowedEvents.length) {
          return deniedEvents.length
            ? { id, destination, queued: CONSENT_WAIT }
            : { id, destination, skipped: true };
        }

        // Circuit-breaker gate, after the consent decision: while the breaker
        // is open, every admitted event fails with `breaker-open` (counted,
        // DLQ, one cause line). Presence-gated: inert unless `config.breaker`
        // is set. A half-open breaker admits this pass as its single probe.
        const breaker = breakerState(collector, destination, canonicalId);
        if (breaker.state === 'blocked') {
          const error = breaker.error;
          const failed = recordFailure(
            collector,
            destination,
            id,
            allowedEvents.map((entry) => entry.event),
            error,
          );
          settle(allowedEvents, { kind: 'failed', reason: failed, error });
          return { id, destination, failed, error };
        }

        // Events present in the queue before init: the consent-denied ones
        // just requeued. Anything else found there after init was parked by
        // a concurrent push while the init flush was running.
        const parked = new Set(destination.queuePush);

        // An init of this destination (with its queue flush) is running in
        // another pass: the admitted events queue behind it and that pass
        // delivers them right after its own, so the destination receives its
        // events in push order. This push answers only once its events were
        // tried (delivered, or failed with the reason, a failed init's too),
        // never before: a producer must not acknowledge an untried event.
        if (initsRunning.has(destination)) {
          releaseProbeSlot();
          // Entries another push queued already keep their own waiter.
          const outcomes = allowedEvents
            .filter((entry) => !waiting.has(entry))
            .map(
              (entry) =>
                new Promise<EntryOutcome>((resolve) =>
                  waiting.set(entry, resolve),
                ),
            );
          holdOrRefuse(allowedEvents);
          return passOutcome(id, destination, await Promise.all(outcomes));
        }

        // Initialize the destination if needed. An init that throws, or
        // returns false (runtime guard: `not-ready`), fails the admitted
        // events through the outcome sink; init is re-attempted on the next
        // push. Allowed: at least one event cleared the per-event consent
        // gate above, so initialization is authorized (true) for the
        // chokepoint guard, and the init answers true or throws.
        beginInitCall(destination);
        try {
          await destinationInit(collector, destination, id, true);
        } catch (err) {
          // The events queued behind this init fail with it, in push order
          // after this pass's own.
          const behind = takeWaiting();
          const failed = recordFailure(
            collector,
            destination,
            id,
            [...allowedEvents, ...behind].map((entry) => entry.event),
            err,
            { message: 'destination init failed' },
          );
          // Entries this pass took from the queue may have a waiting push.
          settle([...allowedEvents, ...behind], {
            kind: 'failed',
            reason: failed,
            error: err,
          });
          // An init that did not reach the transport releases the probe.
          if (!isTransportFailure(failed)) releaseProbeSlot();
          return { id, destination, failed, error: err };
        } finally {
          // From here to the take of the arrived entries below runs without
          // a turn, except while a selection round awaits: a pass holds the
          // selection guard then, and every other pass of this destination
          // waits at its own drain round until the holder drained, so only
          // the hold and disabled returns answer queued entries in between;
          // the hold is checked again after the rounds.
          endInitCall(destination);
        }

        // The init flush held the destination: a state delivery did not
        // settle. The allowed events wait as held; the denied ones are queued
        // already.
        if (getStateHold(destination)) {
          releaseProbeSlot();
          return holdOrRefuse(allowedEvents);
        }

        // A consent command ran while init was awaited, or init installed
        // another `config.mapping`: the events in hand, and those a concurrent
        // push parked while the init flush was running, are selected again
        // where their match is stale. Every round runs first; the hold check,
        // the re-gate and the late admission follow in the same turn as the
        // last one. In-hand consent is refreshed only when consent changed: a
        // rules-only change keeps the consent each entry was admitted with.
        const inHand = () =>
          collector.consent !== admittedWith
            ? allowedEvents.map(refresh)
            : allowedEvents;
        const arrivedNow = () =>
          (destination.queuePush || [])
            .filter((queued) => !parked.has(queued))
            .map(refresh);
        let reselected = false;
        for (
          let w =
            selectRound(pass, inHand, false) ??
            selectRound(pass, arrivedNow, true);
          w;
          w =
            selectRound(pass, inHand, false) ??
            selectRound(pass, arrivedNow, true)
        ) {
          reselected = true;
          await w;
        }
        // A round that awaited may have let a state hold start: as after init.
        if (reselected && getStateHold(destination)) {
          releaseProbeSlot();
          return holdOrRefuse(
            allowedEvents.filter((entry) => !pass.failed.has(entry)),
          );
        }

        const deniedAfter: Destination.Queued[] = [];
        if (
          collector.consent !== admittedWith ||
          destination.config.mapping !== rulesAtAdmission
        ) {
          const regated = admit(inHand());
          allowedEvents.splice(0, allowedEvents.length, ...regated.allowed);
          deniedAfter.push(...regated.denied);
        }

        // Events parked by a concurrent push while the init flush was running
        // pass the same consent gate, with the consent that holds now, and go
        // out with this call.
        const queuedAfter = destination.queuePush || [];
        const arrived = queuedAfter.filter((queued) => !parked.has(queued));
        if (arrived.length) {
          destination.queuePush = queuedAfter.filter((queued) =>
            parked.has(queued),
          );
          const late = admit(arrived.map(refresh));
          allowedEvents.push(...late.allowed);
          deniedAfter.push(...late.denied);
        }
        requeue(deniedAfter);

        if (!allowedEvents.length) {
          releaseProbeSlot(); // every event was denied after init
          return deniedAfter.length
            ? { id, destination, queued: CONSENT_WAIT }
            : { id, destination, skipped: true };
        }

        // Process the destinations event queue. A push failed at the
        // transport: the outcome sink recorded it for the breaker.
        let pushRecorded = false;

        // The before and next routes; each resolves per event, hop by hop,
        // with `{ ingest, event }` (the runner resolves nothing ahead).
        const before = destination.config.before;
        const nextConfig = destination.config.next;

        // Compile destination cache once per batch (not per-event).
        // Destination caches operate on events (HIT/MISS keyed by event
        // fields), so the rule shape is always EventCacheRule, not
        // StoreCacheRule.
        const destCacheConfig = destination.config?.cache as
          | Cache.Cache<Cache.EventCacheRule>
          | undefined;
        const compiledDCache = destCacheConfig
          ? compileCache(destCacheConfig)
          : undefined;
        const dCacheStore = compiledDCache
          ? getCacheStore(compiledDCache, collector)
          : undefined;

        // Compile declarative state entries once per batch. `get` runs before
        // the mapping-to-payload push (so it can shape the pushed event);
        // `set` runs after a successful send.
        const dStateEntries = compileStepState(destination.config?.state);
        const dStateGet = dStateEntries?.filter(
          (entry) => entry.mode === 'get',
        );
        const dStateSet = dStateEntries?.filter(
          (entry) => entry.mode === 'set',
        );

        let totalDuration = 0;
        // Events enqueued into a batch in this pass: they wait in the batch
        // window (`queued`, reason `batch`); their counters move to the flush
        // callback (per PROD-004 plan Q9).
        let batchedCount = 0;
        // Events the destination actually received. A before-chain fan-out
        // makes this exceed allowedEvents.length, which counts what entered.
        let pushedCount = 0;
        const outcomes = await Promise.all(
          allowedEvents.map(async (entry): Promise<EntryOutcome> => {
            const event = entry.event;
            // The rule this entry was admitted with; never selected again.
            const selected = admitted.get(entry);
            if (!selected) {
              // Unreachable: admit records the rule of every entry it allows.
              // Never delivered unselected, never silent.
              const error = new StepError('rule not recorded at admission', {
                code: 'mapping',
              });
              const reason = recordFailure(
                collector,
                destination,
                id,
                [event],
                error,
                { breaker: false },
              );
              return { kind: 'failed', reason, error };
            }
            // The entry's name before its `before` chain, for the rename check.
            const entryName = event.name;
            // What became of this event (its before chain may fan it out).
            const tally: {
              delivered: number;
              batched: number;
              response?: unknown;
              failure?: { reason: FailureReason; error: unknown };
            } = { delivered: 0, batched: 0 };
            const settled = (): EntryOutcome =>
              tally.failure
                ? {
                    kind: 'failed',
                    ...tally.failure,
                    delivered: tally.delivered,
                  }
                : tally.delivered
                  ? {
                      kind: 'delivered',
                      count: tally.delivered,
                      response: tally.response,
                    }
                  : tally.batched
                    ? { kind: 'batched' }
                    : { kind: 'skipped' };

            // Merge collector user into event (collector as base, event
            // overrides): as it is now, and only what an event may hold.
            event.user = assign(usableObject(user) || {}, event.user);

            // Full cache check: before the before chain (skips everything on HIT)
            let cacheMiss: { key: string; ttl: number } | undefined;
            let cacheValue: unknown;
            if (compiledDCache?.stop && dCacheStore) {
              const cacheContext = createMappingRoot(destIngest, event);
              const cacheResult = await checkCache(
                compiledDCache,
                dCacheStore,
                cacheContext,
                undefined,
                collector,
              );
              if (cacheResult?.status === 'HIT') {
                return settled(); // Skip before chain + push
              }
              if (cacheResult?.status === 'MISS') {
                cacheMiss = {
                  key: cacheResult.key,
                  ttl: cacheResult.rule.ttl,
                };
              }
            }

            // Run post-collector transformer chain if configured for this
            // destination
            let children: Array<{ event: WalkerOS.Event; ingest: Ingest }> = [
              { event, ingest: destIngest },
            ];
            let destRespond = meta.respond;
            if (before !== undefined) {
              const chainPath = `destination.${id}.before`;
              const chainResult = await runTransformerChain(
                collector,
                transformers,
                before,
                event,
                destIngest,
                meta.respond,
                chainPath,
              );

              // A transformer of this destination's before chain failed: the
              // destination did not get the event. The transformer's failure
              // is counted and logged already; the destination reports it.
              if (chainResult.failure) {
                tally.failure = {
                  reason: chainResult.failure.reason,
                  error: `Transformer "${chainResult.failure.by}" failed: ${chainResult.failure.reason.message}`,
                };
                ensureDestStatus(collector, canonicalId).failed++;
              }

              if (chainResult.copies.length === 0) {
                if (chainResult.failure) return settled();
                // Dropped or stopped: THIS destination skips the event; other
                // destinations are unaffected.
                emitDestinationState(
                  collector,
                  id,
                  'skip',
                  event,
                  destIngest,
                  (state) => {
                    state.skipReason = 'dropped';
                    state.meta = {
                      by: chainResult.droppedBy ?? 'route',
                      at: chainPath,
                    };
                  },
                );
                return settled();
              }

              // Update respond if the chain produced a wrapped one
              if (chainResult.respond) destRespond = chainResult.respond;

              // A before chain may fan one event into several. Every child is
              // delivered, each with the ingest it finished with.
              children = chainResult.copies.map((copy) => ({
                event: copy.event as WalkerOS.Event,
                ingest: copy.ingest,
              }));
            }

            // Delivers one child of the before chain, from the step-level
            // cache check through the destination.next chain. Runs once per
            // child, so a fan-out reaches the destination in full. Returns
            // whether the child was actually delivered.
            const deliverOne = async (
              processedEvent: WalkerOS.Event | null,
              childIngest: Ingest,
              sharedMiss: { key: string; ttl: number } | undefined,
              selected: Mapping.Result,
            ): Promise<boolean> => {
              // The pre-chain key is derived from the one event that entered,
              // so a fan-out shares it and one write covers every child. A
              // step-level key is derived from THIS child, so it is the
              // child's own and must be written here.
              let cacheMiss = sharedMiss;
              let ownKey = false;

              // Step-level cache check: after before chain, skip only push on HIT
              if (compiledDCache && !compiledDCache.stop && dCacheStore) {
                const cacheContext = createMappingRoot(
                  childIngest,
                  processedEvent ?? undefined,
                );
                const cacheResult = await checkCache(
                  compiledDCache,
                  dCacheStore,
                  cacheContext,
                  undefined,
                  collector,
                );
                if (cacheResult?.status === 'HIT') {
                  return false; // Skip push, deduplicated
                }
                if (cacheResult?.status === 'MISS') {
                  cacheMiss = {
                    key: cacheResult.key,
                    ttl: cacheResult.rule.ttl,
                  };
                  ownKey = true;
                }
              }

              // state[get]: enrich the event before the mapping-to-payload push.
              if (dStateGet && dStateGet.length > 0 && processedEvent) {
                processedEvent = await runStepState(
                  collector,
                  dStateGet,
                  processedEvent,
                  childIngest,
                );
              }

              const pushStart = Date.now();
              let pushFailed = false;
              const result = await tryCatchAsync(pushMapped, (err) => {
                // The one outcome sink: counters, DLQ, breaker, one cause
                // line. pushMapped emitted the observer error record already.
                const reason = recordFailure(
                  collector,
                  destination,
                  id,
                  [processedEvent!],
                  err,
                  { observed: true },
                );
                tally.failure = { reason, error: err };
                if (isTransportFailure(reason)) pushRecorded = true;
                pushFailed = true;
                return undefined;
              })(
                collector,
                destination,
                id,
                processedEvent!,
                selected,
                childIngest,
                destRespond,
                ownConsent.has(entry) || entry.reason === 'held',
              );
              totalDuration += Date.now() - pushStart;

              // A rule that ignores the event: deliberately not sent, a skip.
              if (isIgnoredResult(result)) return false;

              // Destination cache MISS. A per-child key is written now; the
              // shared pre-chain key is recorded and written once after every
              // child settles. The stored value is a dedup marker, since
              // neither cache check reads it back.
              if (
                cacheMiss &&
                dCacheStore &&
                destination.config.mock === undefined
              ) {
                if (ownKey) {
                  storeCache(
                    dCacheStore,
                    cacheMiss.key,
                    result ?? true,
                    cacheMiss.ttl,
                  );
                } else if (cacheValue === undefined) {
                  cacheValue = result ?? true;
                }
              }

              // state[set]: stash from the event after a successful send. A
              // batched-enqueue is not a real send (the sentinel is returned
              // before delivery), so set is deferred until flush. The
              // flush-path write is a documented follow-up, not handled here
              // yet.
              if (
                !pushFailed &&
                !isBatchedResult(result) &&
                dStateSet &&
                dStateSet.length > 0 &&
                processedEvent
              ) {
                processedEvent = await runStepState(
                  collector,
                  dStateSet,
                  processedEvent,
                  childIngest,
                );
              }

              // Capture the last response (for single event pushes).
              // Batched-enqueue sentinel is NOT a real response; don't surface it.
              if (result !== undefined && !isBatchedResult(result)) {
                tally.response = result;
              }
              if (isBatchedResult(result)) {
                tally.batched++;
                batchedCount++;
                return false;
              }
              if (pushFailed) return false;

              // Run destination.next chain after successful push
              if (nextConfig) {
                // Write push response to ingest for destination.next transformers
                if (result !== undefined) {
                  childIngest._response = result;
                }

                // Delivery already happened: a stop only ends this chain.
                const nextResult = await runTransformerChain(
                  collector,
                  transformers,
                  nextConfig,
                  processedEvent!,
                  childIngest,
                  destRespond,
                  `destination.${id}.next`,
                );
                if (nextResult.respond) destRespond = nextResult.respond;
              }

              return true;
            };

            for (const child of children) {
              // A `before` rename onto another rule: that rule and its consent do not apply.
              if (child.event.name !== entryName)
                reportRuleNotApplied(
                  pass,
                  selected.mappingKey ?? '',
                  child.event.name,
                );
              // Each child gets its own step-level cache decision; the
              // full-check miss recorded before the chain is shared, since it
              // was computed from the one event that entered. Only a child
              // that actually reached the destination counts as delivered.
              if (
                await deliverOne(child.event, child.ingest, cacheMiss, selected)
              ) {
                tally.delivered++;
                pushedCount++;
              }
            }

            // One write per request, after every child settled.
            if (
              cacheMiss &&
              dCacheStore &&
              cacheValue !== undefined &&
              destination.config.mock === undefined
            ) {
              storeCache(dCacheStore, cacheMiss.key, cacheValue, cacheMiss.ttl);
            }

            return settled();
          }),
        );

        // Events queued behind this pass's init answer their own pushes;
        // this pass reports its own events.
        const own: EntryOutcome[] = [];
        allowedEvents.forEach((entry, index) => {
          if (waiting.has(entry)) settle([entry], outcomes[index]);
          else own.push(outcomes[index]);
        });

        // Settle a probe this pass may hold: a transport failure was
        // recorded by the outcome sink; otherwise a synchronous delivery
        // closes the breaker, and a pass that reached no transport (every
        // event ignored, deduplicated, dropped, failed by a before chain or
        // by its mapping) releases it. A batched pass settles in its flush,
        // which records its own outcome.
        if (!pushRecorded) {
          if (pushedCount) recordBreaker(collector, destination, id, 'success');
          else if (!batchedCount) releaseProbeSlot();
        }

        return passOutcome(id, destination, own, totalDuration);
      }),
    );
  } finally {
    for (const [, destination] of passes) settleWaiting(destination);
  }

  // A push whose own event failed its rule selection answers with that
  // failure, worst first: never as skipped (the loop below drops skipped
  // outcomes). The outcome sink counted it already.
  results = results.map((result) => {
    const failure = arrivalFailures.get(result.id);
    return failure && !result.failed
      ? {
          ...result,
          skipped: undefined,
          failed: failure.reason,
          error: failure.error,
        }
      : result;
  });

  // Build result objects
  const done: Record<string, Destination.Ref> = {};
  const queued: Record<string, Destination.Ref> = {};
  const failed: Record<string, Destination.Ref> = {};

  for (const result of results) {
    if (result.skipped) continue;

    const destination = result.destination;
    const ref: Destination.Ref = {
      type: destination.type || 'unknown',
      data: result.response, // Capture push() return value
    };

    // Kept under the canonical id, as every other count of the destination;
    // the refs keep the map key.
    const destStatus = ensureDestStatus(
      collector,
      destination.config.id || result.id,
    );
    const now = Date.now();

    // Refresh point-in-time buffer sizes after the destination's push pass.
    destStatus.queuePushSize = destination.queuePush?.length ?? 0;
    destStatus.dlqSize = destination.dlq?.length ?? 0;

    // Every event delivered synchronously in the pass counts, whatever else
    // happened in it.
    const delivered = result.delivered ?? 0;
    if (delivered > 0) {
      destStatus.count += delivered;
      destStatus.lastAt = now;
      destStatus.duration += result.totalDuration || 0;
      collector.status.out += delivered;
    }

    if (result.failed) {
      // Counted, DLQ'd and logged by the outcome sink already.
      ref.error = result.error;
      ref.reason = result.failed;
      failed[result.id] = ref;
      destStatus.lastAt = now;
      if (!delivered) destStatus.duration += result.totalDuration || 0;
    } else if (delivered > 0) {
      done[result.id] = ref;
    } else if ((result.batched ?? 0) > 0) {
      // In a batch window: delivered (and counted) when the batch flushes.
      ref.reason = BATCH_WAIT;
      queued[result.id] = ref;
    } else if (result.queued) {
      ref.reason = result.queued;
      queued[result.id] = ref;
    }
    // Otherwise every event was skipped on purpose (ignored, deduplicated by
    // the cache, dropped by a before chain): nothing to report.
  }

  return createPushResult({
    event,
    ...(Object.keys(done).length && { done }),
    ...(Object.keys(queued).length && { queued }),
    ...(Object.keys(failed).length && { failed }),
  });
}

/**
 * Initializes a destination.
 *
 * @template Destination
 * @param collector - The walkerOS collector instance.
 * @param destination - The destination to initialize.
 * @param destId - The destination ID.
 * @returns Whether the destination was initialized successfully.
 */
/**
 * Run a destination's own `init()` and return the config to install, marked
 * initialized. An `init()` that throws, returns false (`StepError` code
 * `not-ready`), or does not settle within the destination's timeout
 * (`DestinationTimeoutError`, code `timeout`) throws. The caller installs the
 * config, so an attempt that settles after its timeout installs nothing; the
 * next push starts a new one.
 */
async function runDestinationInit(
  collector: Collector.Instance,
  destination: Destination.Instance,
  init: NonNullable<Destination.Instance['init']>,
  destId: string,
): Promise<Destination.Config> {
  // Create scoped logger for this destination: [type:id] or [unknown:id]
  const destType = destination.type || 'unknown';
  const destLogger = collector.logger.scope(destType);

  const context: Destination.Context = {
    collector,
    logger: destLogger,
    id: destId,
    config: destination.config,
    env: mergeEnvironments(destination.env, destination.config.env),
    reportError: buildReportError(
      collector,
      'destination',
      destId,
      destLogger,
      destination,
    ),
  };

  destLogger.debug('init');

  const initStarted = Date.now();
  emitDestinationState(collector, destId, 'init', undefined, undefined);

  const timeoutMs = resolveDestinationTimeout(destination.config.timeout);
  let configResult;
  try {
    configResult = await withTimeout(
      Promise.resolve(
        useHooks(
          init,
          'DestinationInit',
          collector.hooks,
          collector.logger,
        )(context),
      ),
      timeoutMs,
      `Destination "${destId}" init timed out after ${timeoutMs}ms`,
    );
  } catch (err) {
    emitDestinationState(
      collector,
      destId,
      'error',
      undefined,
      undefined,
      (state) => {
        state.durationMs = Date.now() - initStarted;
        state.error = observerStepError(err);
      },
    );
    throw err;
  }

  // Runtime guard: bundled code is not typechecked, so an init may still
  // return false. Without this, `{ ...(false || config), init: true }`
  // would install a destination with its settings missing.
  if (returnedFalse(configResult)) throw initReturnedFalse();

  // The config to install, marked initialized; the caller installs it.
  return {
    ...(configResult || destination.config),
    init: true, // Remember that the destination was initialized
  };
}

/**
 * Initialize a destination and flush its queued `on()` deliveries. Installing
 * the initialized config and opening the flush happen in one synchronous
 * step: no delivery can see the destination initialized while its older
 * queued entries are not yet flushing, so nothing overtakes them.
 */
async function initAndFlush(
  collector: Collector.Instance,
  destination: Destination.Instance,
  init: Destination.Instance['init'],
  destId: string,
): Promise<boolean> {
  // A destination without an `init` has nothing to run: it is marked
  // initialized, and its queued deliveries flush below.
  destination.config = init
    ? await runDestinationInit(collector, destination, init, destId)
    : { ...destination.config, init: true };

  // Flush queued on() events now that destination is initialized. The
  // queue stays live while the flush runs: a delivery that arrives in the
  // meantime is appended behind the older entries (see
  // `deliverStateToDestination`), so deliveries to this destination reach
  // its handler strictly in order. `config.init` is already set, so a
  // concurrent push would go straight out: while the flush carries a state
  // entry the hold covers the whole flush and is released once at its end.
  if (destination.queueOn?.length) {
    // The flush runs inside a cascade (the command's own, when one is open):
    // a handler that re-emits state reaches the same bound as on the live
    // path instead of appending to this queue without end.
    const exitCascade = enterCascade(collector);
    beginInitFlush(destination);
    try {
      for (
        let current = destination.queueOn?.shift();
        current;
        current = destination.queueOn?.shift()
      ) {
        await callDestinationOn(
          collector,
          destination,
          destId,
          current.type,
          current.data,
        );
      }
    } catch (err) {
      // A FatalError stopped the flush. The state entries it never reached
      // were marked when queued; they did not reach the handler, so they
      // are lost and the destination stays held until they are delivered.
      for (const { type } of destination.queueOn || []) {
        if (isStateDelivery(type)) markStateLost(collector, destination, type);
      }
      destination.queueOn = [];
      throw err;
    } finally {
      endInitFlush(collector, destination);
      exitCascade();
    }
  }

  if (init)
    collector.logger.scope(destination.type || 'unknown').debug('init done');
  return true;
}

/**
 * Inits in progress (init plus flush), per destination: a second caller (a
 * runtime add and a state command overlapping) waits for the running one
 * instead of starting another `init()`.
 */
const initsRunning = new WeakMap<Destination.Instance, Promise<boolean>>();

export async function destinationInit<Destination extends Destination.Instance>(
  collector: Collector.Instance,
  destination: Destination,
  destId: string,
  // Fail-closed consent gate. Callers MUST pass an affirmative allow decision
  // (per-event on the push path, collector-consent on the queueOn path). The
  // default is false so any future call site that forgets fails closed: a
  // consent-gated destination is never initialized without a cleared gate.
  allowed = false,
): Promise<boolean> {
  // Check if the destination was initialized properly or try to do so. A
  // destination without an `init` runs a no-op one, through the same consent
  // gate and queue flush, so its queued `on()` deliveries reach it.
  if (!destination.config.init) {
    // Defense-in-depth: refuse to init a destination that declares a consent
    // requirement unless the gate was cleared. We do NOT re-derive consent from
    // collector state here, because the push path's decision may rest on an
    // event's individual consent this function cannot see; re-deriving would
    // wrongly block a legitimate event-level override.
    if (!allowed && getRequiredConsent(destination.config).length > 0) {
      collector.logger
        .scope(destination.type || 'unknown')
        .debug('init blocked: consent gate not cleared');
      return false;
    }
    // One init per destination, init and its queue flush as one unit: a
    // concurrent caller waits until the destination is initialized and
    // flushed instead of starting another init().
    const running = initsRunning.get(destination);
    if (running) return running;
    // Nothing to run and nothing queued: initialized at once, without a
    // turn, so this destination's events keep their place among its
    // siblings' (a destination without `init` delivered at once before).
    if (!destination.init && !destination.queueOn?.length) {
      destination.config = { ...destination.config, init: true };
      return true;
    }
    const started = initAndFlush(
      collector,
      destination,
      destination.init,
      destId,
    );
    initsRunning.set(destination, started);
    try {
      return await started;
    } finally {
      initsRunning.delete(destination);
    }
  }

  return true; // Destination is ready to push
}

/**
 * Pushes an event to a single destination: selects its rule and pushes it.
 * Handles mapping and batching; it gates no consent, neither
 * `config.consent` nor a rule's `consent`.
 *
 * @template Destination
 * @param collector - The walkerOS collector instance.
 * @param destination - The destination to push to.
 * @param destId - The destination ID.
 * @param event - The event to push.
 * @param ingest - Mutable ingest context flowing through the pipeline.
 * @returns Whether the event was pushed successfully.
 */
export async function destinationPush<Destination extends Destination.Instance>(
  collector: Collector.Instance,
  destination: Destination,
  destId: string,
  event: WalkerOS.Event,
  ingest?: Ingest,
  respond?: RespondFn,
): Promise<unknown> {
  return pushMapped(
    collector,
    destination,
    destId,
    event,
    undefined,
    ingest,
    respond,
    true, // the caller decided consent: a batched event goes out as pushed
  );
}

/**
 * The push body. `selected` is the rule the destination selected as the
 * event entered it (`{}`: no rule); `undefined` selects it here. A batch
 * sends an event `asAdmitted` (it came with its producer's consent, or was
 * held with the consent it was pushed with); any other batched event is
 * checked against the collector's consent at the flush.
 */
async function pushMapped<Destination extends Destination.Instance>(
  collector: Collector.Instance,
  destination: Destination,
  destId: string,
  event: WalkerOS.Event,
  selected: Mapping.Result | undefined,
  ingest?: Ingest,
  respond?: RespondFn,
  asAdmitted = false,
): Promise<unknown> {
  const { config } = destination;

  // A rule `condition` that throws fails the event (`mapping`): reported to
  // observers here, like any failed push, then rethrown to the outcome sink.
  let processed: Awaited<
    ReturnType<typeof processEventMapping<WalkerOS.Event>>
  >;
  try {
    processed = await processEventMapping(event, config, collector, selected);
  } catch (err) {
    emitDestinationState(collector, destId, 'error', event, ingest, (state) => {
      state.error = observerStepError(err);
    });
    throw err;
  }

  // An ignored event is a deliberate skip: counted in `ignored`, never `done`.
  if (processed.ignore) {
    recordSkip(collector, destination, destId, event, 'ignored');
    const { mappingKey } = processed;
    emitDestinationState(collector, destId, 'skip', event, ingest, (state) => {
      state.skipReason = 'ignored';
      if (mappingKey) state.mappingKey = mappingKey;
    });
    return IGNORED_RESULT;
  }

  // Create scoped logger for this destination: [type] or [unknown]
  const destType = destination.type || 'unknown';
  const destLogger = collector.logger.scope(destType);

  const context: Destination.PushContext = {
    collector,
    logger: destLogger,
    id: destId,
    config,
    data: processed.data,
    rule: processed.mapping,
    ingest: ingest!,
    env: {
      ...mergeEnvironments(destination.env, config.env),
      ...(respond ? { respond } : {}),
    },
    reportError: buildReportError(
      collector,
      'destination',
      destId,
      destLogger,
      destination,
    ),
  };

  // Mock interception — replaces the actual destination.push() call
  if (config.mock !== undefined) {
    destLogger.debug('mock', { event: processed.event.name });
    return config.mock;
  }

  const eventMapping = processed.mapping;
  // Presence, not truthiness: batch: 0 is a valid 0 ms wait, not "disabled".
  const ruleHasBatch = eventMapping?.batch !== undefined;
  const mappingKey = ruleHasBatch
    ? processed.mappingKey || '* *'
    : BATCH_ALL_KEY;

  if (
    (ruleHasBatch || config.batch !== undefined) &&
    destination.pushBatch &&
    config.mock === undefined
  ) {
    // Initialize batch registry on destination (not on shared mapping config)
    destination.batches = destination.batches || {};

    // Get or create batch state for this mapping key
    if (!destination.batches[mappingKey]) {
      const batched: Destination.Batch<unknown> = {
        key: mappingKey,
        entries: [],
        events: [],
        data: [],
      };

      // Resolve scheduling options: mapping-level overrides destination-level.
      // Mapping rule `batch` (number form = wait; object = wait/size/age).
      // Destination config `batch` (number = wait; object = wait/size/age).
      const ruleOpts = normalizeBatchOptions(eventMapping?.batch);
      const destOpts = normalizeBatchOptions(config.batch);
      const wait =
        ruleOpts.wait ??
        destOpts.wait ??
        // No wait at either layer means "rely on size/age only"; pick a
        // long debounce so wait is effectively never the trigger.
        DEFAULT_BATCH_AGE;
      const size = ruleOpts.size ?? destOpts.size ?? DEFAULT_BATCH_SIZE;
      const age = ruleOpts.age ?? destOpts.age ?? DEFAULT_BATCH_AGE;

      // Capture references the flush closure needs. ingest, respond, and
      // per-event eventMapping are read from `entries`, NOT from this scope,
      // so the closure does NOT leak the first event's context.
      const baseEnv = mergeEnvironments(destination.env, config.env);

      // The sends on their way, what makes each fail before its timeout, and
      // the error of a shutdown that gave up on them: nothing is sent after it.
      const sends = new Set<
        Promise<Destination.BatchFlushOutcome | undefined>
      >();
      const giveUps = new Set<(error: unknown) => void>();
      let gaveUp: unknown;

      const flushBatch = async (): Promise<
        Destination.BatchFlushOutcome | undefined
      > => {
        const batchState = destination.batches![mappingKey];
        const currentBatched = batchState.batched;
        if (currentBatched.entries.length === 0) return undefined;

        const destIdResolved = destination.config.id || destId;
        const destStatus = ensureDestStatus(collector, destIdResolved);

        // An entry sent as admitted goes out; any other follows the
        // collector's consent as it is now: a denied one leaves the batch as
        // a consent skip.
        const entries = currentBatched.entries.filter((entry) => {
          if (ownConsent.has(entry)) return true;
          const check = checkConsent(
            getRequiredConsent(destination.config, entry.rule),
            collector.consent,
          );
          if ('granted' in check) return true;
          emitDestinationState(
            collector,
            destId,
            'skip',
            entry.event,
            entry.ingest,
            (state) => {
              state.skipReason = 'consent';
              state.consent = { ...collector.consent };
              state.meta = { required: { ...check.unmet } };
            },
          );
          recordSkip(collector, destination, destId, entry.event, 'consent');
          return false;
        });
        destStatus.inFlightBatch = Math.max(
          0,
          (destStatus.inFlightBatch ?? 0) -
            (currentBatched.entries.length - entries.length),
        );
        currentBatched.entries = [];
        currentBatched.events = [];
        currentBatched.data = [];
        if (!entries.length) return { delivered: 0, failed: 0 };

        const snapshot: Destination.Batch<unknown> = {
          key: currentBatched.key,
          entries,
          events: entries.map((entry) => entry.event),
          data: entries.map((entry) => entry.data).filter(isDefined),
        };

        const rep = snapshot.entries[0];
        const batchContext: Destination.PushBatchContext = {
          collector,
          logger: destLogger,
          id: destId,
          config,
          data: undefined,
          rule: batchState.isDefault ? undefined : rep.rule,
          ingest: rep.ingest!,
          env: {
            ...baseEnv,
            ...(rep.respond ? { respond: rep.respond } : {}),
          },
          reportError: buildReportError(
            collector,
            'destination',
            destId,
            destLogger,
            destination,
          ),
        };

        destLogger.debug('push batch', { events: snapshot.entries.length });

        const flushStarted = Date.now();

        // Rows the destination named as failed, index -> that row's error. A
        // whole-batch throw fails every row instead, tracked separately so a
        // thrown `undefined` still counts as a failure.
        const failedRows = new Map<number, unknown>();
        let batchThrew = false;
        let batchError: unknown;
        let failure: FailureReason | undefined;

        // Number of entries treated as delivered after the flush settles.
        // Whole-batch success (void) = all; whole-batch failure (throw) = 0;
        // partial outcome = total minus the entries reported failed.
        let succeededCount = snapshot.entries.length;

        const batchTimeoutMs = resolveDestinationTimeout(config.timeout);
        let giveUp: (error: unknown) => void = () => undefined;
        const outcome = await tryCatchAsync(
          (
            batchArg: Destination.Batch<unknown>,
            ctxArg: Destination.PushBatchContext,
          ) => {
            if (gaveUp) throw gaveUp;
            return withTimeout(
              Promise.race([
                useHooks(
                  destination.pushBatch!,
                  'DestinationPushBatch',
                  collector.hooks,
                  collector.logger,
                )(batchArg, ctxArg),
                new Promise<never>((_, reject) => {
                  giveUp = reject;
                  giveUps.add(giveUp);
                }),
              ]),
              batchTimeoutMs,
              `Destination "${destId}" batch delivery timed out after ${batchTimeoutMs}ms`,
            );
          },
          (err) => {
            succeededCount = 0;
            batchThrew = true;
            batchError = err;
            // The whole batch failed: every entry through the one outcome
            // sink (counters, DLQ, breaker, one cause line). The per-entry
            // observer records follow below.
            failure = recordFailure(
              collector,
              destination,
              destIdResolved,
              snapshot.entries.map((entry) => entry.event),
              err,
              {
                observed: true,
                message: 'Push batch failed',
                // The deadline says nothing about the destination.
                breaker: !gaveUp,
              },
            );
            return undefined;
          },
          // Or each batch would leave some memory behind until the stop.
          () => void giveUps.delete(giveUp),
        )(snapshot, batchContext);

        // Partial-failure path: pushBatch resolved a BatchOutcome listing the
        // entries that did not succeed. Only those fail, each with its own
        // error, through the outcome sink; the rest are delivered. One line
        // summarizes the rows by cause (the error's `code`, else its
        // `name`), with a count and the first message as a sample.
        // Partial-failure rows are breaker-neutral. Out-of-range indices are
        // ignored defensively.
        if (isBatchOutcome(outcome) && outcome.failed.length > 0) {
          for (const row of outcome.failed) {
            const entry = snapshot.entries[row.index];
            if (!entry || failedRows.has(row.index)) continue;
            const rowError =
              row.error ??
              new Error(
                `Push batch entry ${row.index} failed (no per-row error provided)`,
              );
            failedRows.set(row.index, rowError);
          }
          const causes = new Map<string, { code: string; count: number }>();
          for (const [index, rowError] of failedRows) {
            const reason = recordFailure(
              collector,
              destination,
              destIdResolved,
              [snapshot.entries[index].event],
              rowError,
              { observed: true, report: false, breaker: false },
            );
            failure = failure ?? reason;
            const code =
              rowError instanceof Error &&
              'code' in rowError &&
              typeof rowError.code === 'string'
                ? rowError.code
                : rowError instanceof Error
                  ? rowError.name
                  : 'Error';
            const cause = causes.get(code);
            if (cause) cause.count++;
            else causes.set(code, { code, count: 1 });
          }
          succeededCount = Math.max(
            0,
            snapshot.entries.length - failedRows.size,
          );
          // One cause line, keyed on the first row's reason; the message
          // counts the rows and names each cause (the error's `code`, else
          // its `name`) with its count.
          if (failure)
            reportCause(
              collector,
              collector.logger,
              {
                step: stepId('destination', destIdResolved),
                code: failure.code,
                status: failure.status,
              },
              `Push batch partial failure: ${failedRows.size} of ${snapshot.entries.length} entries failed (${[
                ...causes.values(),
              ]
                .map((cause) => `${cause.code} x${cause.count}`)
                .join(', ')})`,
              {
                type: destination.type,
                count: failedRows.size,
                retryable: failure.retryable,
                error: failure.message,
              },
            );
        }

        // Batch outcomes fan out one frame per entry, emitted once the flush
        // has settled so each frame states that entry's real outcome. A single
        // batch-level frame covered N events and identified none, so a failure
        // marked no event errored and every entry kept reading as delivered.
        // Each entry gets exactly one frame: a flush frame only if the
        // destination delivered that row, an error frame if it failed it (a
        // throw fails every row, a BatchOutcome fails the rows it names). A
        // failed row therefore can never also carry a delivery confirmation,
        // and the partition matches the one the DLQ and counters used above.
        // An error frame here means the row was not delivered and will not be
        // retried: nothing drains `destination.dlq`, which is a bounded
        // in-memory buffer kept for inspection and evicted oldest-first.
        const settledAt = Date.now();
        if (observed(collector)) {
          snapshot.entries.forEach((entry, index) => {
            const failed = batchThrew || failedRows.has(index);
            const journey = journeyFields(entry.event, entry.ingest, collector);
            const state = stepState(
              collector,
              stepId('destination', destId),
              'destination',
              failed ? 'error' : 'flush',
              typeof entry.event.id === 'string' ? entry.event.id : '',
              settledAt,
              journey,
            );
            state.batch = { size: snapshot.entries.length, index };
            // Every frame carries the transport latency, so a batched delivery
            // is as measurable as the non-batched `out` path.
            state.durationMs = settledAt - flushStarted;
            if (failed) {
              const err = batchThrew ? batchError : failedRows.get(index);
              state.error = observerStepError(err);
            }
            emitStep(collector, state);
          });
        }

        destLogger.debug('push batch done');

        // Every flush, delivered or failed, adds its time once and one
        // latency count, whatever the batch size.
        destStatus.duration += settledAt - flushStarted;
        recordLatency(destStatus, settledAt - flushStarted);

        // Decrement in-flight regardless of outcome.
        destStatus.inFlightBatch = Math.max(
          0,
          (destStatus.inFlightBatch ?? 0) - snapshot.entries.length,
        );

        if (succeededCount > 0) {
          destStatus.count += succeededCount;
          destStatus.lastAt = Date.now();
          collector.status.out += succeededCount;
          // Any delivered rows mean the transport worked: success closes the
          // breaker (a whole-batch throw was recorded by the outcome sink).
          // Partial-failure rows are breaker-neutral (recorded with
          // `breaker: false` above).
          recordBreaker(collector, destination, destId, 'success');
        }

        return {
          delivered: succeededCount,
          failed: snapshot.entries.length - succeededCount,
          ...(failure ? { reason: failure } : {}),
        };
      };

      const scheduler = debounce(
        () => {
          // Once the collector stops a settled one stays: the shutdown names a
          // batch that failed before it looked.
          const send = flushBatch().finally(() => {
            if (!collector.hasShutdown) sends.delete(send);
          });
          sends.add(send);
          return send;
        },
        { wait, size, age },
      );

      destination.batches[mappingKey] = {
        batched,
        isDefault: !ruleHasBatch, // created via config.batch, not a rule's own batch
        batchFn: () => {
          void scheduler();
        },
        flush: async (error) => {
          if (error) {
            gaveUp = error;
            for (const giveUp of giveUps) giveUp(error);
          }
          // The scheduler sends what waits first, which makes it one of `sends`.
          const [, ...outcomes] = await Promise.all([
            scheduler.flush(),
            ...sends,
          ]);
          return outcomes.reduce(
            (sum, outcome) =>
              sum && outcome
                ? {
                    delivered: sum.delivered + outcome.delivered,
                    failed: sum.failed + outcome.failed,
                    reason: sum.reason ?? outcome.reason,
                  }
                : (sum ?? outcome),
            undefined,
          );
        },
      };
    }

    // Add per-event entry into the batch.
    const batchState = destination.batches[mappingKey];
    const batchEntry: Destination.BatchEntry = {
      event: processed.event,
      ingest,
      respond,
      rule: eventMapping,
      data: processed.data,
    };
    if (asAdmitted) ownConsent.add(batchEntry);
    batchState.batched.entries.push(batchEntry);
    batchState.batched.events.push(processed.event);
    if (isDefined(processed.data)) batchState.batched.data.push(processed.data);

    // Emit a per-event in/out pair at enqueue time so observers see every
    // event that entered the batch, not just the later flush frame. Enqueue is
    // synchronous, so there is no vendor call to time and no durationMs. The
    // out record carries the batch coordinates: size is the queue length after
    // this enqueue, index is this entry's slot. The coordinates live on the
    // out record only.
    if (observed(collector)) {
      const batchEventId =
        typeof processed.event.id === 'string' ? processed.event.id : '';
      const batchJourney = journeyFields(event, ingest, collector);
      const enqueuedAt = Date.now();
      const batchInState = stepState(
        collector,
        stepId('destination', destId),
        'destination',
        'in',
        batchEventId,
        enqueuedAt,
        batchJourney,
      );
      if (processed.mappingKey) batchInState.mappingKey = processed.mappingKey;
      if (processed.event.consent) {
        batchInState.consent = { ...processed.event.consent };
      }
      batchInState.inEvent = processed.event;
      emitStep(collector, batchInState);

      const batchOutState = stepState(
        collector,
        stepId('destination', destId),
        'destination',
        'out',
        batchEventId,
        enqueuedAt,
        batchJourney,
      );
      if (processed.mappingKey) batchOutState.mappingKey = processed.mappingKey;
      batchOutState.outEvent = processed.event;
      batchOutState.batch = {
        size: batchState.batched.entries.length,
        index: batchState.batched.entries.length - 1,
      };
      emitStep(collector, batchOutState);
    }

    // In-flight bookkeeping for operational visibility.
    const destIdResolved = destination.config.id || destId;
    const destStatus = ensureDestStatus(collector, destIdResolved);
    destStatus.inFlightBatch = (destStatus.inFlightBatch ?? 0) + 1;

    // Trigger debounced batch (also handles size/age caps internally).
    batchState.batchFn();

    // Signal "enqueued to batch, not delivered" so the aggregation pass
    // in pushToDestinations skips the synchronous `count` increment.
    return BATCHED_RESULT;
  } else {
    destLogger.debug('push', { event: processed.event.name });

    // Emit a per-event observer pair around the destination.push call so
    // observers see the work this destination did for this event.
    const eventIdValue =
      typeof processed.event.id === 'string' ? processed.event.id : '';
    const journey = observed(collector)
      ? journeyFields(event, ingest, collector)
      : undefined;
    const pushStarted = Date.now();
    if (journey) {
      const inState = stepState(
        collector,
        stepId('destination', destId),
        'destination',
        'in',
        eventIdValue,
        pushStarted,
        journey,
      );
      if (processed.mappingKey) inState.mappingKey = processed.mappingKey;
      if (processed.event.consent) {
        inState.consent = { ...processed.event.consent };
      }
      inState.inEvent = processed.event;
      emitStep(collector, inState);
    }

    try {
      // It's time to go to the destination's side now. Race the push against a
      // per-destination timeout so a hung delivery becomes a thrown failure
      // that flows into the SAME catch -> tryCatchAsync onError -> DLQ path a
      // real throw uses. The race is per call, so it never affects siblings.
      const timeoutMs = resolveDestinationTimeout(config.timeout);
      const response = await withTimeout(
        Promise.resolve(
          useHooks(
            destination.push,
            'DestinationPush',
            collector.hooks,
            collector.logger,
          )(processed.event, context),
        ),
        timeoutMs,
        `Destination "${destId}" delivery timed out after ${timeoutMs}ms`,
      );

      const pushFinished = Date.now();
      recordLatency(
        ensureDestStatus(collector, destination.config.id || destId),
        pushFinished - pushStarted,
      );
      if (observed(collector)) {
        const outState = stepState(
          collector,
          stepId('destination', destId),
          'destination',
          'out',
          eventIdValue,
          pushFinished,
          journey ?? journeyFields(event, ingest, collector),
        );
        outState.durationMs = pushFinished - pushStarted;
        outState.outEvent = processed.event;
        if (isDefined(response)) {
          outState.meta = { ...outState.meta, response };
        }
        if (processed.mappingKey) outState.mappingKey = processed.mappingKey;
        emitStep(collector, outState);
      }

      destLogger.debug('push done');

      return response;
    } catch (err) {
      const { mappingKey } = processed;
      const failedAt = Date.now();
      recordLatency(
        ensureDestStatus(collector, destination.config.id || destId),
        failedAt - pushStarted,
      );
      emitDestinationState(
        collector,
        destId,
        'error',
        processed.event,
        ingest,
        (state) => {
          state.durationMs = failedAt - pushStarted;
          state.error = observerStepError(err);
          if (mappingKey) state.mappingKey = mappingKey;
        },
      );
      throw err;
    }
  }
}

/**
 * Creates a standardized result object for push operations.
 *
 * @param partialResult - A partial result to merge with the default result.
 * @returns The push result.
 */
export function createPushResult(
  partialResult?: Partial<Elb.PushResult>,
): Elb.PushResult {
  return {
    ok: !partialResult?.failed,
    ...partialResult,
  };
}

/**
 * Register a single destination from its init definition.
 * Merges code config, user config, and chain config.
 * Used by initDestinations and activatePending.
 */
export function registerDestination(
  def: Destination.Init,
): Destination.Instance {
  const { code, config = {}, env = {}, cache, state } = def;
  const { config: configWithBefore } = extractChainProperty(def, 'before');
  const { config: configWithChains } = extractChainProperty(
    { ...def, config: configWithBefore },
    'next',
  );
  const mergedConfig = { ...code.config, ...config, ...configWithChains };
  // Merge definition-level cache into config for runtime access
  if (cache) mergedConfig.cache = cache;
  // Merge definition-level state into config; a config-level state wins.
  if (state !== undefined && mergedConfig.state === undefined)
    mergedConfig.state = state;
  const mergedEnv = mergeEnvironments(code.env, env);
  return { ...code, config: mergedConfig, env: mergedEnv };
}

/**
 * Registration checks of a destination, logged once at ERROR (a config value
 * without effect): a `batch` without `pushBatch` (events would go to `push`
 * one by one), and, behind the `__WALKEROS_VALIDATE__` build flag (CLI
 * bundles check at build time), mapping keys that do nothing at the
 * destination position and, with `chains`, the transformers its `before` and
 * `next` name (checked once transformers exist). The destination still runs.
 */
export function checkDestinationRegistration(
  collector: Collector.Instance,
  id: string,
  destination: Destination.Instance,
  chains = false,
): void {
  const { config } = destination;
  const logger = collector.logger.scope(destination.type || 'unknown');

  if (!destination.pushBatch) {
    const batchPaths = getMappingKeyPaths(config, 'config', {
      config: ['batch'],
      rule: ['batch'],
    });
    if (batchPaths.length)
      logger.error(
        `Destination ${id}: ${batchPaths.map((path) => `\`${path}\``).join(', ')} has no effect: the destination has no pushBatch, so events go to push one by one`,
      );
  }

  if (typeof __WALKEROS_VALIDATE__ === 'undefined' || __WALKEROS_VALIDATE__) {
    const paths = getMappingNoOpPaths('destination', config, 'config');
    if (paths.length)
      logger.error(
        `Destination ${id}: ${getMappingNoOpMessage('destination', paths)}`,
      );
    if (chains) {
      checkChainTargets(collector, `destination.${id}.before`, config.before);
      checkChainTargets(collector, `destination.${id}.next`, config.next);
    }
  }
}

/**
 * Initializes a map of destinations using ONLY the unified code/config/env pattern.
 * Does NOT call destination.init() - that happens later during push with proper consent checks.
 *
 * @param destinations - The destinations to initialize.
 * @param collector - The collector instance for destination init context.
 * @returns The initialized destinations.
 */
export async function initDestinations(
  collector: Collector.Instance,
  destinations: Destination.InitDestinations = {},
): Promise<Collector.Destinations> {
  const result: Collector.Destinations = {};

  for (const [id, def] of Object.entries(destinations)) {
    warnStateOff(
      collector,
      stepId('destination', id),
      def.config?.state ?? def.code.config?.state ?? def.state,
    );
    if (def.config?.require?.length) {
      collector.pending.destinations[id] = def;
      continue;
    }
    result[id] = registerDestination(def);
    checkDestinationRegistration(collector, id, result[id]);
  }

  return result;
}

/**
 * Merges destination environment with config environment
 * Config env takes precedence over destination env for overrides
 */
export function mergeEnvironments(
  destinationEnv?: Destination.Env,
  configEnv?: Destination.Env,
): Destination.Env {
  // If neither environment exists, return empty object
  if (!destinationEnv && !configEnv) return {};

  // If only one exists, return it
  if (!configEnv) return destinationEnv!;
  if (!destinationEnv) return configEnv;

  // Both exist - merge objects with configEnv taking precedence
  if (isObject(destinationEnv) && isObject(configEnv)) {
    return { ...destinationEnv, ...configEnv };
  }

  // If they're not both objects, config env overrides destination env
  return configEnv;
}
