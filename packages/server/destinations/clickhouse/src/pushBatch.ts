import { deliver } from './deliver';
import type { PushBatchFn } from './types';

/**
 * Sends one flushed batch, its rows in entry order.
 *
 * Resolving tells the collector the whole batch landed; throwing tells it the
 * whole batch did not, and it dead letters every entry and records one
 * transport failure.
 *
 * An insert succeeds or fails as a whole and names no row, so an outcome per
 * entry exists only for a batch too large for one insert: when some of its
 * inserts landed, it names the entries of the others. With none landed the
 * batch throws, because the collector counts an outcome where nothing succeeded
 * as neither a success nor a failure, and a total outage would pass the breaker
 * unseen.
 */
export const pushBatch: PushBatchFn = (batch, context) =>
  deliver(batch.entries, context);
