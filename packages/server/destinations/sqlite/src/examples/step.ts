import type { Flow } from '@walkeros/core';
import { createEvent, getEvent } from '@walkeros/core';
import type { Settings } from '../types';

/** The database file `walkeros setup` creates the table in. */
const settings: Partial<Settings> = { sqlite: { url: './events.db' } };

/** The insert of a canonical row; an `event_id` already stored is skipped. */
const insertInto = (table: string) =>
  `INSERT INTO ${table} ("timestamp", "event_id", "name", "entity", "action", "session_id", "user_id", "page_url", "page_title", "referrer_url", "data", "globals", "consent") VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?) ON CONFLICT(event_id) DO NOTHING`;

/**
 * Canonical insert into the default `events` table. `out` records the
 * INSERT and the row bound to it.
 */
export const defaultInsert: Flow.StepExample<Partial<Settings>> = {
  title: 'Default insert',
  description:
    'A walker event is inserted into the events table that walkeros setup creates, with canonical columns and JSON-encoded sections; an event id already stored is skipped.',
  in: getEvent('page view', {
    timestamp: 1700000100000,
    id: 'evt-1',
    user: { session: 'sess-1', id: 'user-42' },
    data: { id: '/', title: 'Home' },
    source: {
      type: 'browser',
      platform: 'web',
      url: 'https://example.com/',
      referrer: 'https://example.com/prev',
    },
    globals: { env: 'prod' },
    consent: { analytics: true },
  }),
  settings,
  out: [
    [
      'SqliteDriver.execute',
      insertInto('events'),
      [
        1700000100000,
        'evt-1',
        'page view',
        'page',
        'view',
        'sess-1',
        'user-42',
        'https://example.com/',
        'Home',
        'https://example.com/prev',
        JSON.stringify({ id: '/', title: 'Home' }),
        JSON.stringify({ env: 'prod' }),
        JSON.stringify({ analytics: true }),
      ],
    ],
  ],
};

/**
 * Custom table name. Verifies table overrides while using the canonical column set.
 */
export const customTable: Flow.StepExample<Partial<Settings>> = {
  title: 'Custom table',
  description:
    'A destination-level table setting inserts events into a custom SQLite table with the same column layout.',
  in: createEvent({
    name: 'form submit',
    timestamp: 1700000101000,
    id: 'evt-2',
    user: { session: 'sess-99', id: '' },
    data: { id: 'contact-form', name: 'contact' },
    source: {
      type: 'browser',
      platform: 'web',
      url: 'https://example.com/contact',
    },
    globals: {},
    consent: {},
  }),
  settings: { sqlite: { url: './events.db', table: 'siteEvents' } },
  out: [
    [
      'SqliteDriver.execute',
      insertInto('siteEvents'),
      [
        1700000101000,
        'evt-2',
        'form submit',
        'form',
        'submit',
        'sess-99',
        '',
        'https://example.com/contact',
        '',
        '',
        JSON.stringify({ id: 'contact-form', name: 'contact' }),
        JSON.stringify({}),
        JSON.stringify({}),
      ],
    ],
  ],
};

/**
 * Order event with numeric data. Confirms JSON serialization of nested values.
 */
export const orderComplete: Flow.StepExample<Partial<Settings>> = {
  title: 'Order insert',
  description:
    'An order complete is inserted with numeric data serialized as JSON in the data column.',
  in: getEvent('order complete', {
    timestamp: 1700000102000,
    id: 'evt-3',
    user: { session: '', id: '' },
    data: { id: 'ORD-1', value: 99 },
    source: { type: 'collector', schema: '4' },
    globals: {},
    consent: {},
  }),
  settings,
  out: [
    [
      'SqliteDriver.execute',
      insertInto('events'),
      [
        1700000102000,
        'evt-3',
        'order complete',
        'order',
        'complete',
        '',
        '',
        '',
        '',
        '',
        JSON.stringify({ id: 'ORD-1', value: 99 }),
        JSON.stringify({}),
        JSON.stringify({}),
      ],
    ],
  ],
};

/**
 * Table override per rule -- routes this event to a dedicated table.
 */
export const tableOverride: Flow.StepExample<Partial<Settings>> = {
  title: 'Table override',
  description:
    'A mapping rule overrides the target table so specific events are inserted into a dedicated SQLite table, which has to exist.',
  in: getEvent('order complete', {
    timestamp: 1700000103000,
    id: 'evt-4',
    user: { session: '', id: '' },
    data: { id: 'ORD-2', value: 42 },
    source: { type: 'collector', schema: '4' },
    globals: {},
    consent: {},
  }),
  settings,
  mapping: {
    settings: {
      table: 'orders',
    },
  },
  out: [
    [
      'SqliteDriver.execute',
      insertInto('orders'),
      [
        1700000103000,
        'evt-4',
        'order complete',
        'order',
        'complete',
        '',
        '',
        '',
        '',
        '',
        JSON.stringify({ id: 'ORD-2', value: 42 }),
        JSON.stringify({}),
        JSON.stringify({}),
      ],
    ],
  ],
};

/**
 * Ignored event -- mapping.ignore: true produces no insert call.
 */
export const ignoredEvent: Flow.StepExample<Partial<Settings>> = {
  public: false,
  in: createEvent({
    name: 'debug noise',
    timestamp: 1700000104000,
    id: 'evt-5',
    source: { type: 'collector', schema: '4' },
  }),
  mapping: { ignore: true },
  out: [],
};

/**
 * Silent rule -- mapping.silent: true writes nothing.
 */
export const silentRule: Flow.StepExample<Partial<Settings>> = {
  public: false,
  description: 'A rule with silent: true inserts no row.',
  in: getEvent('page view', { timestamp: 1700000105000, id: 'evt-6' }),
  mapping: { silent: true },
  out: [],
};

/** A data mapping that resolves to nothing writes nothing, never the whole event. */
export const consentGatedDataDenied: Flow.StepExample<Partial<Settings>> = {
  public: false,
  description:
    'A data mapping that resolves to nothing writes nothing: its only value waits for marketing consent.',
  in: getEvent('product view', {
    consent: { functional: true },
    user: { email: 'person@example.com' },
  }),
  mapping: {
    data: {
      map: { email: { key: 'user.email', consent: { marketing: true } } },
    },
  },
  out: [],
};

/**
 * A data mapping writes its object as the row into a table the operator made
 * (schema: 'manual'): the keys are the columns, object values JSON-encoded.
 */
export const dataMapped: Flow.StepExample<Partial<Settings>> = {
  public: false,
  description:
    'A data mapping writes its object as the row: its keys are the columns of the table, object and array values are JSON-encoded.',
  in: getEvent('product view', { timestamp: 1700000106000, id: 'evt-7' }),
  settings: { sqlite: { url: ':memory:', schema: 'manual' } },
  mapping: {
    data: {
      map: {
        name: 'name',
        product_id: 'data.id',
        details: { map: { color: 'data.color', size: 'data.size' } },
      },
    },
  },
  out: [
    [
      'SqliteDriver.execute',
      'INSERT INTO events ("name", "product_id", "details") VALUES (?, ?, ?)',
      ['product view', 'ers', JSON.stringify({ color: 'black', size: 'l' })],
    ],
  ],
};

/** A mapped key that is no SQL identifier fails the push before any insert. */
export const columnNotIdentifier: Flow.StepExample<Partial<Settings>> = {
  public: false,
  description:
    'A data mapping key that is not an SQL identifier fails the push with code mapping, not retryable, and nothing is inserted.',
  in: getEvent('product view', { timestamp: 1700000107000, id: 'evt-8' }),
  mapping: { data: { map: { 'a b': 'name' } } },
  out: [],
  outcome: { status: 'failed', code: 'mapping', retryable: false },
};
