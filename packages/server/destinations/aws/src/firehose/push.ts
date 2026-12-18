import type { PushFn } from './types';
import { isDefined, mappedData } from '@walkeros/core';
import { resolveSettings } from './config';
import { deliver } from './lib/deliver';

/**
 * Sends one event as one record. Resolves once AWS confirmed it, else throws.
 * A silent rule has no record of its own: nothing to send.
 */
export const push: PushFn = async function (event, context) {
  const { config, env, logger, rule } = context;
  const settings = resolveSettings(config.settings);

  if (!rule?.silent) {
    const mapped = mappedData(context);
    if (mapped.set && !isDefined(mapped.data))
      logger.debug('Data mapping resolved to nothing, nothing written', {
        event: event.name,
      });
    else {
      const [failure] = await deliver(
        [{ event, mapped, rule }],
        settings,
        env,
        logger,
      );
      if (failure) throw failure.error;
    }
  }
};
