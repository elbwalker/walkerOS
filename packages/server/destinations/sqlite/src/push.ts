import type { PushFn, SqliteClient, SqliteSettings } from './types';
import {
  getErrorMessage,
  isArray,
  isObject,
  isString,
  mappedData,
  StepError,
  withoutRemoved,
} from '@walkeros/core';
import {
  buildCreateTableSql,
  buildInsertSql,
  CANONICAL_COLUMNS,
  eventToRow,
} from './serialize';
import { tableExists } from './setup';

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

/**
 * A mapped row the table cannot take fails the same way on every attempt, so
 * the mapping is what to fix: a column the table lacks or a value the driver
 * cannot bind (better-sqlite3 binds no boolean), read from the driver's own
 * text. The error names the column, never the value.
 */
function unfitRow(
  error: unknown,
  columns: readonly string[],
  row?: readonly unknown[],
): StepError | undefined {
  const message = getErrorMessage(error);
  const missing = /has no column named (\w+)/.exec(message);
  const column =
    missing?.[1] ??
    (row && /can only bind/.test(message)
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
 * Check a table and prepare its insert: the legacy `schema: 'auto'` creates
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
): Promise<RunInsert> {
  const own = table === (sqlite.table ?? 'events');
  if (sqlite._legacyAutoCreate) {
    try {
      await client.execute(buildCreateTableSql(table));
    } catch (err) {
      throw new StepError('SQLite CREATE TABLE failed', {
        code: 'transport',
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
        cause: err,
      });
    }
    if (!exists)
      throw new StepError(
        own
          ? `SQLite table "${table}" not found in ${sqlite.url}. ` +
              `Run "walkeros setup destination.${id}" to create it.`
          : `SQLite table "${table}" (rule settings.table) not found in ${sqlite.url}.`,
        { code: 'config' },
      );
  }
  try {
    return await client.prepare(buildInsertSql(table, columns));
  } catch (err) {
    // A mapped row's columns; the canonical ones fail as before.
    const unfit = columns !== CANONICAL_COLUMNS && unfitRow(err, columns);
    throw (
      unfit ||
      new StepError('SQLite prepare failed', { code: 'transport', cause: err })
    );
  }
}

/**
 * The insert of a table and column list, checked and prepared at its first
 * push, once per table and column list. A failed attempt is retried at the
 * next push.
 */
function insertOf(
  sqlite: SqliteSettings,
  client: SqliteClient,
  id: string,
  table: string,
  columns: readonly string[],
): Promise<RunInsert> {
  const inserts = (sqlite._ready ??= new Map());
  // shortcut: never evicted, so a data mapping whose keys come from the event
  // (data: 'data') adds an insert per new key set; cap it if such flows appear.
  const key = `${table} (${columns.join(', ')})`;
  let ready = inserts.get(key);
  if (!ready) {
    const preparing = prepareTable(sqlite, client, id, table, columns);
    preparing.catch(() => {
      if (inserts.get(key) === preparing) inserts.delete(key);
    });
    inserts.set(key, preparing);
    ready = preparing;
  }
  return ready;
}

/**
 * A constraint violation (a duplicate id under the setup's unique index, a
 * NOT NULL column) fails the same way on every attempt: not retryable.
 */
function isConstraintError(error: unknown): boolean {
  if (!(error instanceof Error)) return false;
  const code: unknown = Reflect.get(error, 'code');
  return typeof code === 'string' && code.startsWith('SQLITE_CONSTRAINT');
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
  const runInsert = await insertOf(sqlite, client, id, effectiveTable, columns);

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
        retryable: !isConstraintError(error),
        cause: error,
      })
    );
  }
  logger.debug('SQLite INSERT complete', { table: effectiveTable });
};
