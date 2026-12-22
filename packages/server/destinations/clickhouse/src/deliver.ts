import type { Destination } from '@walkeros/core';
import {
  clockOffsetNote,
  isObject,
  mappedData,
  reportCause,
  StepError,
  stepId,
  withoutRemoved,
} from '@walkeros/core';
import {
  AnswerError,
  adviceFor,
  classify,
  errnoOf,
  errorCode,
} from './classify';
import { resolveSettings } from './config';
import { eventToRow } from './eventToRow';
import type { InsertEntry } from './insert';
import { insertRows } from './insert';
import type { Mapping, Types } from './types';

/**
 * One event on its way to the table, with whatever a mapping produced for it.
 * The collector's own batch entry, so a flushed batch travels here unchanged
 * and a single push builds the same shape for its one event.
 */
type Entry = Destination.BatchEntry<Mapping>;

/**
 * The row one entry contributes, and the event id that identifies it.
 *
 * A flow with a data mapping hands the row it wants in `data`, and that object
 * travels verbatim: it replaces the canonical shape wholesale, so a partner
 * whose table is not the reference DDL configures its columns in the flow.
 * Without a data mapping the event, less the rule's `remove` paths, is
 * converted. A data mapping that resolved to nothing, or to no object,
 * contributes no row.
 *
 * The id comes from the event either way. A mapped row need not carry one, and
 * the deduplication token cannot be read from a value that may be absent.
 */
function toInsertEntry(
  { event, rule, data }: Entry,
  context: Destination.Context<Types>,
): InsertEntry[] {
  const mapped = mappedData({ ...context, rule, data }, { object: true });
  if (!mapped.set)
    return [{ row: eventToRow(withoutRemoved(event, rule)), id: event.id }];
  if (mapped.data) return [{ row: mapped.data, id: event.id }];
  context.logger.debug('Data mapping resolved to nothing, nothing written', {
    event: event.name,
  });
  return [];
}

/**
 * Sends one set of entries and says what happened to them.
 *
 * Both entry points arrive here, so a single event and a flushed batch take the
 * same path: one insert, one retry budget, one line per outcome, and one place
 * that decides what a row looks like. The settings are resolved here rather
 * than in each caller because core carries them in the slot a user writes, the
 * client optional and the defaults unapplied, so they have to be narrowed once
 * per delivery.
 *
 * A failure is thrown as the package's own StepError: the collector reads a
 * throw as the whole delivery failing, every event goes to the dead letter
 * queue, one line is logged and one transport failure is recorded against the
 * destination's breaker. Swallowing the rejection would report lost events as
 * delivered.
 */
export async function deliver(
  entries: readonly Entry[],
  context: Destination.Context<Types>,
): Promise<void> {
  const { config, logger } = context;
  const settings = resolveSettings(config);

  // No row left, no insert (see pushBatch).
  const rows = entries.flatMap((entry) => toInsertEntry(entry, context));
  if (!rows.length) return;
  reportMissing(entries, context);

  try {
    await insertRows(rows, settings, logger, config.timeout);
  } catch (error) {
    throw insertError(error);
  }

  // A landed delivery stays at debug. Every event that arrives produces one of
  // these, so anything louder buries the line that matters.
  logger.debug('ClickHouse insert ok', { rows: rows.length });
}

/**
 * One WARN naming the mapped keys that got no value: the row goes out without
 * them, and ClickHouse fills the columns with their defaults, unseen.
 */
function reportMissing(
  entries: readonly Entry[],
  { config, collector, logger, id }: Destination.Context<Types>,
): void {
  const missing = new Set<string>();
  for (const { rule, data } of entries) {
    if (!isObject(data) || !Object.keys(data).length) continue;
    for (const mapping of [config.data, rule?.data])
      if (isObject(mapping) && isObject(mapping.map))
        for (const key of Object.keys(mapping.map))
          if (data[key] === undefined && !rule?.remove?.includes(key))
            missing.add(key);
  }
  if (!missing.size) return;
  reportCause(
    collector,
    logger,
    { step: stepId('destination', id), code: 'not-sent' },
    `Mapped keys without a value are left out of the row, so ClickHouse fills their columns with the default: ${[...missing].join(', ')}`,
    {},
    'warn',
  );
}

/** The longest answer line a failure message quotes. */
const ANSWER_LINE_MAX = 200;

/** How every answer of the walkerOS data proxy in front of ClickHouse begins. */
const PROXY_PREFIX = 'walkerOS data proxy';

/**
 * The first line of an answer from the walkerOS data proxy, cut short.
 *
 * The client turns a failed answer into an error whose message is the answer
 * body, and reads a ClickHouse code from it only when the body is
 * ClickHouse's. A proxy's refusal therefore arrives with no code and no Node
 * errno, and its first line is the one place the reason is named. Only the
 * walkerOS proxy's own fixed lines are quoted: any other body, ClickHouse's
 * included, can echo the rows or the event it refused.
 */
function proxyLine(error: unknown): string | undefined {
  if (typeof error !== 'object' || error === null) return undefined;
  if (!('message' in error) || typeof error.message !== 'string')
    return undefined;

  const [line = ''] = error.message.trim().split(/\r?\n/, 1);

  return line.startsWith(PROXY_PREFIX)
    ? line.slice(0, ANSWER_LINE_MAX)
    : undefined;
}

/**
 * A failed insert as the package's StepError. The message names the ClickHouse
 * code, or the Node errno of a rejection that never reached the server
 * (`ECONNRESET` is the commonest retryable failure there is), plus the advice
 * for the terminal codes that need one, or else the walkerOS data proxy's
 * reason, or else the status of a signed insert's answer. Never the server's
 * own text: it can quote the rows it could not parse. The original error
 * stays the cause.
 *
 * A signed insert the data server refused (403) is code `auth`, terminal,
 * and names the clock offset when it is more than 5 s either way, since a
 * clock that is off is the one cause the runner's own host can fix. A
 * StepError the insert threw (a signature that was not made) passes as it is.
 */
function insertError(error: unknown): StepError {
  if (error instanceof StepError) return error;
  if (error instanceof AnswerError && error.status === 403)
    return new StepError(
      `The data server refused the insert: 403${clockOffsetNote(error.clockOffset)}`,
      { code: 'auth', status: 403, retryable: false, cause: error },
    );
  const code = errorCode(error);
  const status = error instanceof AnswerError ? error.status : undefined;
  const reason = code ? `code ${code}` : errnoOf(error);
  const line = reason ? undefined : proxyLine(error);
  const detail = reason
    ? ` (${reason})`
    : line
      ? `: ${line}`
      : status
        ? ` (status ${status})`
        : '';
  return new StepError(adviceFor(code) ?? `ClickHouse insert failed${detail}`, {
    code: 'transport',
    status,
    retryable: classify(error) === 'retryable',
    cause: error,
  });
}
