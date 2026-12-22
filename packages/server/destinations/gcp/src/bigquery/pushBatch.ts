import type { PushBatchFn } from './types';
import { mappedData, StepError, withoutRemoved } from '@walkeros/core';
import { eventToRow } from './eventToRow';
import { appendError, ensureWriter, toTableRows } from './writer';

/**
 * Batched push using a single appendRows call.
 *
 * BigQuery appends no row of a request in which it refuses one (`rowErrors`),
 * so such an answer fails every entry through a BatchOutcome: the refused rows
 * as not retryable, the others as retryable, since they can land without it. A
 * whole-append failure (the appendRows call itself rejects, or the writer
 * cannot be opened) throws, routing the entire batch to the DLQ. The collector
 * writes the failure lines; this package writes none of its own.
 */
export const pushBatch: PushBatchFn = async (batch, context) => {
  const { config, logger } = context;
  const settings = config.settings;
  if (!settings)
    throw new StepError('BigQuery settings missing, init() not run', {
      code: 'not-ready',
    });

  // A silent rule has no row of its own, nor has an entry whose data mapping
  // resolved to nothing. Entry indexes stay those of the flushed batch, which
  // the collector maps failures back to.
  const sent = batch.entries.flatMap((entry, index) => {
    if (entry.rule?.silent) return [];
    const mapped = mappedData(
      { ...context, rule: entry.rule, data: entry.data },
      { object: true },
    );
    if (!mapped.set)
      return [
        {
          index,
          row: eventToRow(withoutRemoved(entry.event, entry.rule)),
          mapped: false,
        },
      ];
    if (mapped.data) return [{ index, row: mapped.data, mapped: true }];
    logger.debug('Data mapping resolved to nothing, nothing written', {
      event: entry.event.name,
    });
    return [];
  });
  if (sent.length === 0) return;

  // Open the writer at the first push, or self-heal a broken one (one
  // re-open attempt) before failing. On a failed open this throws, routing the
  // WHOLE batch to the DLQ in-band and feeding the collector's
  // per-destination breaker. Breaker-gated by the collector, so the open runs
  // at most once per admitted batch.
  await ensureWriter(settings, logger);

  const { writer, datasetId, tableId } = settings;
  if (!writer)
    throw new StepError('BigQuery writer is missing', { code: 'not-ready' });

  const rows = toTableRows(sent, settings.fields, context);

  logger.debug('Calling BigQuery Storage Write API (batch)', {
    dataset: datasetId,
    table: tableId,
    rowCount: rows.length,
  });

  let result;
  try {
    // `appendRows` answers synchronously; an injected writer (tests,
    // simulation) may answer with a promise, so its answer is awaited.
    const pending = await writer.appendRows(rows);
    result = await pending.getResult();
  } catch (err) {
    // The whole batch routes to the DLQ; the collector reports it once.
    throw new StepError('BigQuery batch append threw', {
      code: 'transport',
      cause: err,
    });
  }

  // Read before the error status, which comes with them and names no row. A row
  // error's `index` is the row's position in `rows`, typed as a protobuf int64
  // (number, string or Long). Its message can quote the row, so the error
  // names only its code.
  if (result.rowErrors && result.rowErrors.length > 0) {
    const refused = new Map(
      result.rowErrors.map((rowError) => [
        Number(rowError.index),
        rowError.code,
      ]),
    );
    // The collector's one line per flush quotes the first failed entry, which
    // is often a row beside the refused one: it names the cause too.
    const [[first, code]] = refused;
    const cause = `row ${first + 1} of ${rows.length}, code ${code}`;
    return {
      failed: sent.map(({ index }, position) => ({
        index,
        error: refused.has(position)
          ? new StepError(
              `BigQuery row append failed (code ${refused.get(position)})`,
              { code: 'transport', retryable: false },
            )
          : new StepError(
              `BigQuery row not appended: another row of its request was refused (${cause})`,
              { code: 'transport', retryable: true },
            ),
      })),
    };
  }

  // The server answered the append with an error status: no row landed, the
  // whole batch fails.
  const failed = appendError(result);
  if (failed) throw failed;

  // Full success: keep at DEBUG to avoid noise on every batch.
  logger.debug('BigQuery batch append ok', {
    ok: rows.length,
    failed: 0,
    offset: result.appendResult?.offset?.value,
  });
};
