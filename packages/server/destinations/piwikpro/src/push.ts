import type { Collector, Logger, WalkerOS } from '@walkeros/core';
import type { Hit, PushBatchFn, PushFn, Settings } from './types';
import type { BuildResult } from './hits';
import { reportCause, StepError, stepId } from '@walkeros/core';
import { normalizeUrl } from './config';
import { buildHits } from './hits';
import { sendHits } from './send';

/**
 * init returns validated settings, but config.init: true skips it, so the url
 * is normalized here as well (idempotent).
 */
function getSettings(settings: Partial<Settings> | undefined): Settings {
  const { url, appId } = settings || {};
  if (!url || !appId)
    throw new StepError('Config settings missing, init() not run', {
      code: 'not-ready',
    });
  return { ...settings, url: normalizeUrl(url), appId };
}

/** An event the rule cannot turn into a request. */
function invalid(reason: string): StepError {
  return new StepError(`Piwik PRO cannot send the event: ${reason}`, {
    code: 'missing-input',
  });
}

/** The WARN lines of a built event: values sent as mapped, a late hit. */
function inform(
  result: Extract<BuildResult, { hits: Hit[] }>,
  event: WalkerOS.Event,
  step: string,
  collector: Collector.Instance,
  logger: Logger.Instance,
): void {
  if (result.warned.length)
    reportCause(
      collector,
      logger,
      { step, code: 'mapping' },
      'Piwik PRO got mapped values outside its documented type',
      { event: event.name, error: [...new Set(result.warned)].join(', ') },
      'warn',
    );
  if (result.outsideWindow)
    reportCause(
      collector,
      logger,
      { step, code: 'outside-window' },
      'Piwik PRO drops hits backdated more than 24 hours',
      { event: event.name },
      'warn',
    );
}

export const push: PushFn = async function (
  event,
  { config, rule, data, ingest, collector, env, logger, id },
) {
  const settings = getSettings(config.settings);
  const result = await buildHits(
    { event, rule, data, ingest },
    settings,
    collector,
  );

  if ('invalid' in result) throw invalid(result.invalid);

  // A skip is deliberate (a silent rule with nothing else to send): no request.
  if ('hits' in result) {
    inform(result, event, stepId('destination', id), collector, logger);
    await sendHits(result.hits, settings, env, config, logger);
  }
};

export const pushBatch: PushBatchFn = async function (
  batch,
  { config, collector, env, logger, id },
) {
  const settings = getSettings(config.settings);
  const results = await Promise.all(
    batch.entries.map(({ event, rule, data, ingest }) =>
      buildHits({ event, rule, data, ingest }, settings, collector),
    ),
  );

  // An event the rule cannot send fails on its own; the rest still goes out.
  const hits: Hit[] = [];
  const failed: Array<{ index: number; error: StepError }> = [];
  results.forEach((result, index) => {
    if ('invalid' in result)
      failed.push({ index, error: invalid(result.invalid) });
    else if ('hits' in result) {
      inform(
        result,
        batch.entries[index].event,
        stepId('destination', id),
        collector,
        logger,
      );
      hits.push(...result.hits);
    }
  });

  if (hits.length) await sendHits(hits, settings, env, config, logger);

  return failed.length ? { failed } : undefined;
};
