import type {
  Collector,
  Destination,
  Elb,
  Lifecycle,
  Logger,
} from '@walkeros/core';
import {
  isDefined,
  reportCause,
  StepError,
  stepId,
  toFailureReason,
} from '@walkeros/core';
import { createPushResult, mergePushResults } from './destination';
import { pushesSettled } from './in-flight';

/** The longest one batch of a `walker flush` may take. */
const FLUSH_TIMEOUT = 5000;

/** What a shutdown keeps for the destinations to close, whatever else hangs. */
const CLOSE_RESERVE_MS = 500;

/** What is left of a deadline (epoch ms), never below 0. */
function timeLeft(deadlineAt: number): number {
  return Math.max(0, deadlineAt - Date.now());
}

/**
 * Settles as `work` does, or rejects with a `timeout` StepError once `ms`
 * have passed. With no time left it rejects at once, unless `work` has
 * already settled. Its timer never outlives it.
 */
async function raceTimeout<T>(
  work: T | Promise<T>,
  ms: number,
  message: string,
): Promise<T> {
  const timedOut = () => new StepError(message, { code: 'timeout' });
  if (ms <= 0) return Promise.race([work, Promise.reject(timedOut())]);
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([
      work,
      new Promise<never>((_, reject) => {
        timer = setTimeout(() => reject(timedOut()), ms);
      }),
    ]);
  } finally {
    if (timer) clearTimeout(timer);
  }
}

/**
 * Destroy all steps in pipeline order: sources → destinations → transformers
 * → stores, each phase within what is left of `deadlineAt` (epoch ms).
 * Called by the collector's `shutdown` command handler.
 *
 * Between the sources and the destinations it waits for the pushes that
 * entered before the shutdown began, so their events reach the destinations
 * before batches flush and destinations close. Sources, pushes and batches end
 * `CLOSE_RESERVE_MS` before the deadline: a destination may send what it holds
 * as it closes.
 *
 * Answers `ok: false` naming each destination under `failed` whose batch
 * failed or did not settle in time (`phase: 'flush'`, its events count as
 * failed), or whose `destroy` timed out or threw (`phase: 'destroy'`, it did
 * not close cleanly, so events it buffered may be lost), and with a `timeout`
 * reason naming the pushes still running at the deadline. A source,
 * transformer or store whose destroy fails is logged and not named.
 */
export async function destroyAllSteps(
  collector: Collector.Instance,
  deadlineAt: number,
): Promise<Elb.PushResult> {
  const logger = collector.logger;
  const closeAt = deadlineAt - CLOSE_RESERVE_MS;

  // What waits in a batch goes out now, while there is time: the sources and
  // the pushes may take all of it. Phase 2 awaits these sends.
  for (const { batches = {} } of Object.values(collector.destinations))
    for (const batch of Object.values(batches))
      if (batch.batched.entries.length)
        void batch.flush().catch(() => undefined);

  // Phase 1: Sources (stop intake)
  await destroyStepGroup(collector.sources, 'source', logger, closeAt);

  // The pushes admitted before the shutdown began.
  const running = await pushesSettled(collector, closeAt);
  const unfinished =
    running > 0 ? [pushesStillRunning(collector, running)] : [];

  // Phase 2: Destinations, flush pending batches first, then close connections.
  const flushed = await flushDestinationBatches(collector, closeAt);
  const unclosed = await destroyStepGroup(
    collector.destinations,
    'destination',
    logger,
    deadlineAt,
  );

  // Phase 3: Transformers (release caches)
  await destroyStepGroup(
    collector.transformers,
    'transformer',
    logger,
    deadlineAt,
  );

  // Phase 4: Stores (release storage — last, so transformers can flush during their destroy)
  await destroyStepGroup(collector.stores, 'store', logger, deadlineAt);

  // Last: the repeats the cause log counted and never printed.
  collector.causeLog?.flush();

  // A lost batch outranks an unclean close of the same destination.
  return mergePushResults(createPushResult(withPhase(unclosed, 'destroy')), [
    { ...flushed, ...withPhase(flushed.failed ?? {}, 'flush') },
    ...unfinished,
  ]);
}

/**
 * The pushes the deadline cut: `ok: false` with a `timeout` reason naming
 * their number, and one cause line. Their events may be lost.
 */
function pushesStillRunning(
  collector: Collector.Instance,
  count: number,
): Elb.PushResult {
  const reason = toFailureReason(
    new StepError(
      `${count} ${count === 1 ? 'push' : 'pushes'} still running at the shutdown deadline`,
      { code: 'timeout' },
    ),
  );
  reportCause(
    collector,
    collector.logger,
    { step: 'collector', code: reason.code },
    'shutdown deadline passed',
    { retryable: reason.retryable, error: reason.message },
  );
  return createPushResult({ ok: false, reason, error: reason.message });
}

/** The failed refs of one shutdown phase, marked with it; none, no key. */
function withPhase(
  failed: Record<string, Destination.Ref>,
  phase: NonNullable<Destination.Ref['phase']>,
): { failed?: Record<string, Destination.Ref> } {
  const entries = Object.entries(failed);
  if (!entries.length) return {};
  return {
    failed: Object.fromEntries(
      entries.map(([id, ref]) => [id, { ...ref, phase }]),
    ),
  };
}

/**
 * Flush every destination's batches now, the ones on their way included,
 * through each batch's own flush (the one definition `walker shutdown` and
 * `walker flush` share). A failed flush is failed through the outcome sink
 * like any batch. Answers a destination with events in a batch as `done`, or
 * `failed` with the reason; one without is not named. Each batch gets what is
 * left of `deadlineAt` (epoch ms), after which its events count as failed, or
 * 5 s of its own without one, after which it goes on. The collector keeps
 * running.
 */
export async function flushDestinationBatches(
  collector: Collector.Instance,
  deadlineAt?: number,
): Promise<Elb.PushResult> {
  const done: Record<string, Destination.Ref> = {};
  const failed: Record<string, Destination.Ref> = {};

  const flushes = Object.entries(collector.destinations).map(
    async ([id, dest]) => {
      const batches = Object.values(dest.batches || {});
      const ref: Destination.Ref = { type: dest.type || 'unknown' };
      const outcomes = await Promise.all(
        batches.map((batch) =>
          raceTimeout(
            batch.flush(),
            deadlineAt === undefined ? FLUSH_TIMEOUT : timeLeft(deadlineAt),
            `destination '${id}' batch flush timed out`,
          )
            .catch((err) => {
              // The shutdown ends here for the batch: what is in it and on its
              // way fails with this error, like any other send.
              if (deadlineAt !== undefined) return batch.flush(err);
              throw err;
            })
            .catch((err) => {
              const reason = toFailureReason(err);
              ref.reason = reason;
              // A batch that outlasts a `walker flush` goes on, and writes its
              // own line if it fails.
              if (deadlineAt === undefined && reason.code === 'timeout')
                return undefined;
              reportCause(
                collector,
                collector.logger,
                {
                  step: stepId('destination', dest.config.id || id),
                  code: reason.code,
                  status: reason.status,
                },
                'batch flush failed',
                {
                  type: dest.type,
                  retryable: reason.retryable,
                  error: reason.message,
                },
              );
              return undefined;
            }),
        ),
      );
      if (!ref.reason && !outcomes.some(isDefined)) return;
      for (const outcome of outcomes) {
        if (outcome && outcome.reason && !ref.reason)
          ref.reason = outcome.reason;
      }
      if (ref.reason) failed[id] = ref;
      else done[id] = ref;
    },
  );
  await Promise.all(flushes);

  return createPushResult({
    ...(Object.keys(done).length && { done }),
    ...(Object.keys(failed).length && { failed }),
  });
}

/**
 * Destroy one group of steps side by side, each within what is left of
 * `deadlineAt`. Answers the steps whose destroy timed out or threw, by id.
 */
async function destroyStepGroup<
  T extends { config: unknown; env?: unknown; type?: string },
>(
  steps: Record<string, T>,
  label: string,
  rootLogger: Logger.Instance,
  deadlineAt: number,
): Promise<Record<string, Destination.Ref>> {
  const failed: Record<string, Destination.Ref> = {};
  const promises = Object.entries(steps).map(async ([id, step]) => {
    // Access destroy via cast: its DestroyContext<C,E> generic is contravariant,
    // so concrete step types aren't assignable to a structural destroy signature.
    // Safe because we pass each step's own config/env back to its own destroy.
    const destroy = (
      step as {
        destroy?: (ctx: Lifecycle.DestroyContext) => void | Promise<void>;
      }
    ).destroy;
    if (!destroy) return;

    const stepType = step.type || 'unknown';
    const logger = rootLogger.scope(stepType);

    const context: Lifecycle.DestroyContext = {
      id,
      config: step.config,
      env: step.env ?? {},
      logger,
    };

    try {
      await raceTimeout(
        destroy(context),
        timeLeft(deadlineAt),
        `${label} '${id}' destroy timed out`,
      );
    } catch (err) {
      logger.error(`${label} '${id}' destroy failed: ${err}`);
      failed[id] = { type: stepType, reason: toFailureReason(err) };
    }
  });

  await Promise.allSettled(promises);
  return failed;
}
