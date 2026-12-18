import type { PushBatchFn } from './types';
import { isDefined, mappedData } from '@walkeros/core';
import { resolveSettings } from './config';
import { batchOutcome } from '@walkeros/server-core';
import { deliver } from './lib/deliver';

/**
 * Sends a flushed batch. Resolves when every record landed, returns the
 * failed indices when some did, and throws when none did. Silent rules have
 * no record of their own, nor has an entry whose data mapping resolved to
 * nothing: they are not sent and count as delivered.
 */
export const pushBatch: PushBatchFn = async (batch, context) => {
  const { config, env, logger } = context;

  const settings = resolveSettings(config.settings);
  // Each record keeps its index in the flushed batch for the outcome.
  const sending = batch.entries.flatMap((entry, index) => {
    if (entry.rule?.silent) return [];
    const mapped = mappedData({
      ...context,
      rule: entry.rule,
      data: entry.data,
    });
    if (mapped.set && !isDefined(mapped.data)) {
      logger.debug('Data mapping resolved to nothing, nothing written', {
        event: entry.event.name,
      });
      return [];
    }
    return [{ index, item: { event: entry.event, mapped, rule: entry.rule } }];
  });
  const failures = sending.length
    ? await deliver(
        sending.map(({ item }) => item),
        settings,
        env,
        logger,
      )
    : [];

  return batchOutcome(
    batch.entries.length,
    failures.map(({ index, error }) => ({
      index: sending[index].index,
      error,
    })),
  );
};
