import type { Logger } from '@walkeros/core';
import type { PushFn, SqliteClient, SqliteSettings } from './types';
import {
  getErrorMessage,
  isArray,
  isObject,
  isString,
  mappedData,
  StepError,
  toFailureReason,
  withoutRemoved,
} from '@walkeros/core';
import {
  buildCreateTableSql,
  buildInsertSql,
  CANONICAL_COLUMNS,
  eventToRow,
} from './serialize';
import { hasUniqueEventId, tableExists } from './setup';
import { databaseName } from './drivers';

/** A column name the INSERT can carry as is. */
const IDENTIFIER = /^[A-Za-z_][A-Za-z0-9_]*$/;

type RunInsert = (args: ReadonlyArray<unknown>) => Promise<void>;

/** What better-sqlite3 binds: numbers, strings, bigints, buffers and null. */
function isBindable(value: unknown): boolean {
  return (
    value == null ||
    ['number', 'string', 'bigint'].includes(typeof value) ||
    value instanceof Uint8Array
  );
}

/** SQLite codes a retry can heal: a lock, an I/O error, a full disk. */
const RETRYABLE_SQLITE = [
  'SQLITE_BUSY',
  'SQLITE_LOCKED',
  'SQLITE_IOERR',
  'SQLITE_FULL',
];

/**
 * What decides a retry of a failed statement: the HTTP status a libSQL
 * server answered (kept on the error's cause), the SQLite code (an extended
 * code such as SQLITE_IOERR_WRITE counts as its base), else the error's kind.
 */
function failureOf(error: unknown): { status?: number; retryable?: boolean } {
  const cause: unknown = error instanceof Error ? error.cause : undefined;
  const status: unknown =
    typeof cause === 'object' && cause !== null && Reflect.get(cause, 'status');
  if (typeof status === 'number') return { status };
  const code: unknown =
    typeof error === 'object' && error !== null && Reflect.get(error, 'code');
  if (typeof code === 'string' && code.startsWith('SQLITE_'))
    return {
      retryable: RETRYABLE_SQLITE.some(
        (base) => code === base || code.startsWith(`${base}_`),
      ),
    };
  return { retryable: toFailureReason(error).retryable };
}

/**
 * A mapped row the table cannot take fails the same way on every attempt, so
 * the mapping is what to fix: a column the table lacks or a value the driver
 * cannot bind (better-sqlite3 binds no boolean), read from the driver's own
 * text. The error names the column, never the value.
 */
function unfitRow(
  error: unknown,
  columns: readonly string[],
  row: readonly unknown[],
): StepError | undefined {
  const message = getErrorMessage(error);
  const missing = /has no column named (\w+)/.exec(message);
  const column =
    missing?.[1] ??
    (/can only bind/.test(message)
      ? columns.find((_, index) => !isBindable(row[index]))
      : undefined);
  if (column === undefined) return undefined;
  return new StepError(
    missing
      ? `SQLite table has no column "${column}" for the mapped row`
      : `SQLite cannot bind the mapped value of column "${column}"`,
    { code: 'mapping', retryable: false, cause: error },
  );
}

/**
 * Whether the canonical insert can skip an event already stored. Where it
 * cannot, or the indexes cannot be read, the plain insert loses no row.
 */
async function canSkipStored(
  client: SqliteClient,
  table: string,
  logger: Logger.Instance,
): Promise<boolean> {
  try {
    if (await hasUniqueEventId(client, table)) return true;
    logger.warn(
      `SQLite table "${table}" has no unique index on event_id alone, so a redelivered event is stored again. ` +
        'Remove the duplicates, CREATE UNIQUE INDEX on event_id, then restart the flow.',
    );
  } catch (err) {
    logger.warn(
      `SQLite could not read the indexes of table "${table}", so a redelivered event is not skipped.`,
      new StepError('SQLite index probe failed', {
        code: 'transport',
        cause: err,
      }),
    );
  }
  return false;
}

/**
 * Check a table and build its insert: the legacy `schema: 'auto'` creates
 * the table, the default path probes it and fails with `config` when it is
 * missing (with the setup hint for the destination's own table, which setup
 * creates).
 */
async function prepareTable(
  sqlite: SqliteSettings,
  client: SqliteClient,
  id: string,
  table: string,
  columns: readonly string[],
  logger: Logger.Instance,
): Promise<RunInsert> {
  const own = table === (sqlite.table ?? 'events');
  if (sqlite._legacyAutoCreate) {
    try {
      await client.execute(buildCreateTableSql(table));
    } catch (err) {
      throw new StepError('SQLite CREATE TABLE failed', {
        code: 'transport',
        ...failureOf(err),
        cause: err,
      });
    }
  } else if (!sqlite._legacySkipProbe) {
    let exists: boolean;
    try {
      exists = await tableExists(client, table);
    } catch (err) {
      throw new StepError('SQLite table probe failed', {
        code: 'transport',
        ...failureOf(err),
        cause: err,
      });
    }
    // Setup cannot create a table on a connection it does not share.
    const hint =
      own && sqlite.url !== ':memory:'
        ? ` Run "walkeros setup destination.${id}" to create it.`
        : '';
    if (!exists)
      throw new StepError(
        `SQLite table "${table}"${own ? '' : ' (rule settings.table)'} ` +
          `not found in ${databaseName(sqlite.url)}.${hint}`,
        { code: 'config' },
      );
  }
  const skipStored =
    columns === CANONICAL_COLUMNS &&
    (await canSkipStored(client, table, logger));
  const sql = buildInsertSql(table, columns, skipStored);
  return (row) => client.execute(sql, row);
}

/**
 * The insert of a table and column list, checked at its first push, once per
 * table and column list. A failed check is retried at the next push.
 */
function insertOf(
  sqlite: SqliteSettings,
  client: SqliteClient,
  id: string,
  table: string,
  columns: readonly string[],
  logger: Logger.Instance,
): Promise<RunInsert> {
  const inserts = (sqlite._ready ??= new Map());
  // shortcut: never evicted, so a data mapping whose keys come from the event
  // (data: 'data') adds an insert per new key set; cap it if such flows appear.
  const key = `${table} (${columns.join(', ')})`;
  let ready = inserts.get(key);
  if (!ready) {
    const preparing = prepareTable(sqlite, client, id, table, columns, logger);
    preparing.catch(() => {
      if (inserts.get(key) === preparing) inserts.delete(key);
    });
    inserts.set(key, preparing);
    ready = preparing;
  }
  return ready;
}

// A silent rule has no INSERT of its own: nothing to write.
export const push: PushFn = async function (event, context) {
  if (!context.rule?.silent) await insert(event, context);
};

const insert: PushFn = async function (event, context) {
  const { config, rule, logger, id } = context;
  const sqlite = config.settings?.sqlite;
  const client = sqlite?._client;
  if (!sqlite || !client)
    throw new StepError('SQLite client not initialized', {
      code: 'not-ready',
    });

  // A data mapping's object is the row: its keys are the columns.
  const mapped = mappedData(context, { object: true });
  if (mapped.set && !mapped.data) {
    logger.debug('Data mapping resolved to nothing, nothing written', {
      event: event.name,
    });
    return;
  }
  const columns = mapped.data ? Object.keys(mapped.data) : CANONICAL_COLUMNS;
  if (!columns.every((column) => IDENTIFIER.test(column)))
    throw new StepError('SQLite column name is not an identifier', {
      code: 'mapping',
      retryable: false,
    });
  const row = mapped.data
    ? Object.values(mapped.data).map((value) =>
        isObject(value) || isArray(value) ? JSON.stringify(value) : value,
      )
    : eventToRow(withoutRemoved(event, rule));

  const ruleSettings = rule?.settings ?? {};
  const ruleTable = isString(ruleSettings.table) ? ruleSettings.table : '';

  // A rule may write to its own table; each table is checked once.
  const effectiveTable = ruleTable || sqlite.table || 'events';
  const runInsert = await insertOf(
    sqlite,
    client,
    id,
    effectiveTable,
    columns,
    logger,
  );

  logger.debug('SQLite INSERT', {
    table: effectiveTable,
    eventName: event.name,
  });

  try {
    await runInsert(row);
  } catch (error) {
    // The collector reports it; the driver's own message stays the cause.
    throw (
      (mapped.data && unfitRow(error, columns, row)) ||
      new StepError('SQLite INSERT failed', {
        code: 'transport',
        ...failureOf(error),
        cause: error,
      })
    );
  }
  logger.debug('SQLite INSERT complete', { table: effectiveTable });
};
