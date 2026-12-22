import type { WalkerOS } from '@walkeros/core';
import { isObject, isString } from '@walkeros/core';
import type { SetupColumn } from './types';

/**
 * Canonical columns for the auto-created events table. Order matters -- used
 * to build both CREATE TABLE and the INSERT.
 */
export const CANONICAL_COLUMNS = [
  'timestamp',
  'event_id',
  'name',
  'entity',
  'action',
  'session_id',
  'user_id',
  'page_url',
  'page_title',
  'referrer_url',
  'data',
  'globals',
  'consent',
] as const;

/** The canonical columns as the table setup and `schema: 'auto'` create. */
export const CANONICAL_SCHEMA: SetupColumn[] = CANONICAL_COLUMNS.map(
  (name): SetupColumn => ({
    name,
    type: name === 'timestamp' ? 'INTEGER' : 'TEXT',
    ...(name === 'event_id' && { unique: true }),
  }),
);

/** One column of a CREATE TABLE. */
export function columnSql(column: SetupColumn): string {
  const parts: string[] = [column.name, column.type];
  if (column.primaryKey) parts.push('PRIMARY KEY');
  if (column.notNull) parts.push('NOT NULL');
  if (column.unique) parts.push('UNIQUE');
  return parts.join(' ');
}

export function buildCreateTableSql(table: string): string {
  const columns = [
    'id INTEGER PRIMARY KEY AUTOINCREMENT',
    'created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP',
    ...CANONICAL_SCHEMA.map(columnSql),
  ];
  return `CREATE TABLE IF NOT EXISTS ${table} (\n  ${columns.join(',\n  ')}\n)`;
}

/**
 * The insert of a column list, each column quoted (a keyword is a name).
 * `skipStored` leaves out an event whose `event_id` is stored already; SQLite
 * refuses it on a table where `event_id` alone is not unique.
 */
export function buildInsertSql(
  table: string,
  columns: readonly string[] = CANONICAL_COLUMNS,
  skipStored = false,
): string {
  const cols = columns
    .map((column) => `"${column.replace(/"/g, '""')}"`)
    .join(', ');
  const placeholders = columns.map(() => '?').join(', ');
  const skip = skipStored ? ' ON CONFLICT(event_id) DO NOTHING' : '';
  return `INSERT INTO ${table} (${cols}) VALUES (${placeholders})${skip}`;
}

/**
 * Map a walkerOS event onto the canonical column order. JSON blobs are
 * stringified. Missing fields become empty strings / zeros; a missing id is
 * null, which the unique `event_id` never matches (an empty string would).
 */
export function eventToRow(event: WalkerOS.Event): unknown[] {
  const data = isObject(event.data) ? event.data : {};
  const title = isString(data.title) ? data.title : '';

  return [
    typeof event.timestamp === 'number' ? event.timestamp : Date.now(),
    event.id || null,
    event.name ?? '',
    event.entity ?? '',
    event.action ?? '',
    event.user?.session ?? '',
    event.user?.id ?? '',
    event.source?.url ?? '',
    title,
    event.source?.referrer ?? '',
    JSON.stringify(data),
    JSON.stringify(event.globals ?? {}),
    JSON.stringify(event.consent ?? {}),
  ];
}
