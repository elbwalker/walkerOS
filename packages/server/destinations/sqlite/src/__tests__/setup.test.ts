import { createMockLogger, getEvent, Level } from '@walkeros/core';
import { startFlow } from '@walkeros/collector';
import { destinationSQLite } from '..';
import { createBetterSqliteClient, createLibsqlClient } from '../drivers';
import { CANONICAL_COLUMNS } from '../serialize';
import { setup, DEFAULT_SCHEMA, DEFAULT_PRAGMAS } from '../setup';
import type { Config, Env, Settings, SqliteClient } from '../types';

interface SpyCall {
  kind: 'execute' | 'query' | 'prepare' | 'run' | 'close';
  sql?: string;
  args?: ReadonlyArray<unknown>;
}

interface ClientHarness {
  client: SqliteClient;
  calls: SpyCall[];
  setQueryResult: (
    matcher: (sql: string) => boolean,
    rows: ReadonlyArray<Record<string, unknown>>,
  ) => void;
}

function makeClientSpy(): ClientHarness {
  const calls: SpyCall[] = [];
  const queryHandlers: Array<{
    match: (sql: string) => boolean;
    rows: ReadonlyArray<Record<string, unknown>>;
  }> = [];

  const client: SqliteClient = {
    async execute(sql, args = []) {
      calls.push({ kind: 'execute', sql, args });
    },
    prepare(sql) {
      calls.push({ kind: 'prepare', sql });
      return async (args) => {
        calls.push({ kind: 'run', sql, args });
      };
    },
    async query(sql, args = []) {
      calls.push({ kind: 'query', sql, args });
      for (const handler of queryHandlers) {
        if (handler.match(sql)) return handler.rows;
      }
      return [];
    },
    async close() {
      calls.push({ kind: 'close' });
    },
  };

  return {
    client,
    calls,
    setQueryResult(match, rows) {
      queryHandlers.push({ match, rows });
    },
  };
}

function makeConfig(overrides: Partial<Config> = {}): Config {
  return {
    settings: { sqlite: { url: ':memory:', table: 'events' } },
    setup: true,
    ...overrides,
  };
}

describe('setup', () => {
  test('creates table when missing', async () => {
    const logger = createMockLogger();
    const harness = makeClientSpy();
    const env: Env = { client: harness.client };

    const result = await setup({
      id: 'sqlite',
      config: makeConfig(),
      env,
      logger,
    });

    expect(result).toMatchObject({ tableCreated: true });

    const executes = harness.calls.filter((c) => c.kind === 'execute');
    const pragmaSqls = executes
      .map((c) => c.sql ?? '')
      .filter((s) => s.startsWith('PRAGMA'));
    expect(pragmaSqls).toContain('PRAGMA journal_mode = WAL');
    expect(pragmaSqls).toContain('PRAGMA synchronous = NORMAL');
    expect(pragmaSqls).toContain('PRAGMA foreign_keys = ON');
    expect(pragmaSqls).toContain('PRAGMA temp_store = MEMORY');

    const create = executes.find((c) =>
      (c.sql ?? '').startsWith('CREATE TABLE IF NOT EXISTS events'),
    );
    expect(create).toBeDefined();
  });

  test('idempotent re-run reports tableCreated: false when table already exists', async () => {
    const logger = createMockLogger();
    const harness = makeClientSpy();
    harness.setQueryResult(
      (sql) => sql.includes('sqlite_master'),
      [{ name: 'events' }],
    );
    harness.setQueryResult(
      (sql) => sql.includes('PRAGMA table_info'),
      DEFAULT_SCHEMA.map((c, idx) => ({
        cid: idx,
        name: c.name,
        type: c.type,
        notnull: c.notNull ? 1 : 0,
        dflt_value: null,
        pk: c.primaryKey ? 1 : 0,
      })),
    );
    const env: Env = { client: harness.client };

    const result = await setup({
      id: 'sqlite',
      config: makeConfig(),
      env,
      logger,
    });

    expect(result).toMatchObject({ tableCreated: false });
    expect(logger.warn).not.toHaveBeenCalled();
  });

  test('applies pragmas regardless of table existence', async () => {
    const logger = createMockLogger();
    const harness = makeClientSpy();
    harness.setQueryResult(
      (sql) => sql.includes('sqlite_master'),
      [{ name: 'events' }],
    );
    harness.setQueryResult(
      (sql) => sql.includes('PRAGMA table_info'),
      DEFAULT_SCHEMA.map((c, idx) => ({
        cid: idx,
        name: c.name,
        type: c.type,
        notnull: c.notNull ? 1 : 0,
        dflt_value: null,
        pk: c.primaryKey ? 1 : 0,
      })),
    );
    const env: Env = { client: harness.client };

    await setup({ id: 'sqlite', config: makeConfig(), env, logger });

    const pragmaCalls = harness.calls
      .filter((c) => c.kind === 'execute')
      .filter((c) => (c.sql ?? '').startsWith('PRAGMA '));
    expect(pragmaCalls.length).toBe(Object.keys(DEFAULT_PRAGMAS).length);
  });

  test('merges custom pragmas with defaults; overrides win', async () => {
    const logger = createMockLogger();
    const harness = makeClientSpy();
    const env: Env = { client: harness.client };

    await setup({
      id: 'sqlite',
      config: makeConfig({
        setup: { pragmas: { journal_mode: 'DELETE', cache_size: 2000 } },
      }),
      env,
      logger,
    });

    const pragmaSqls = harness.calls
      .filter((c) => c.kind === 'execute')
      .map((c) => c.sql ?? '')
      .filter((s) => s.startsWith('PRAGMA '));

    expect(pragmaSqls).toContain('PRAGMA journal_mode = DELETE');
    expect(pragmaSqls).not.toContain('PRAGMA journal_mode = WAL');
    expect(pragmaSqls).toContain('PRAGMA synchronous = NORMAL');
    expect(pragmaSqls).toContain('PRAGMA cache_size = 2000');
  });

  test('drift detection warns on column type mismatch and never alters', async () => {
    const logger = createMockLogger();
    const harness = makeClientSpy();
    harness.setQueryResult(
      (sql) => sql.includes('sqlite_master'),
      [{ name: 'events' }],
    );
    // Table exists but `timestamp` column is TEXT instead of INTEGER.
    harness.setQueryResult(
      (sql) => sql.includes('PRAGMA table_info'),
      DEFAULT_SCHEMA.map((c, idx) => ({
        cid: idx,
        name: c.name,
        type: c.name === 'timestamp' ? 'TEXT' : c.type,
        notnull: c.notNull ? 1 : 0,
        dflt_value: null,
        pk: c.primaryKey ? 1 : 0,
      })),
    );
    const env: Env = { client: harness.client };

    await setup({ id: 'sqlite', config: makeConfig(), env, logger });

    expect(logger.warn).toHaveBeenCalledWith(
      'setup.drift',
      expect.objectContaining({
        field: 'timestamp',
        declared: 'INTEGER',
        actual: 'TEXT',
      }),
    );

    // Critical: never ALTER TABLE from setup.
    const altered = harness.calls.find(
      (c) =>
        c.kind === 'execute' &&
        (c.sql ?? '').toUpperCase().startsWith('ALTER TABLE'),
    );
    expect(altered).toBeUndefined();
  });

  test('drift detection warns when declared column missing from actual table', async () => {
    const logger = createMockLogger();
    const harness = makeClientSpy();
    harness.setQueryResult(
      (sql) => sql.includes('sqlite_master'),
      [{ name: 'events' }],
    );
    // Actual table is missing the `consent` column.
    harness.setQueryResult(
      (sql) => sql.includes('PRAGMA table_info'),
      DEFAULT_SCHEMA.filter((c) => c.name !== 'consent').map((c, idx) => ({
        cid: idx,
        name: c.name,
        type: c.type,
        notnull: c.notNull ? 1 : 0,
        dflt_value: null,
        pk: c.primaryKey ? 1 : 0,
      })),
    );
    const env: Env = { client: harness.client };

    await setup({ id: 'sqlite', config: makeConfig(), env, logger });

    expect(logger.warn).toHaveBeenCalledWith(
      'setup.drift',
      expect.objectContaining({
        field: 'consent',
        declared: 'TEXT',
        actual: 'missing',
      }),
    );
  });

  test('creates indexes via CREATE INDEX IF NOT EXISTS', async () => {
    const logger = createMockLogger();
    const harness = makeClientSpy();
    const env: Env = { client: harness.client };

    await setup({
      id: 'sqlite',
      config: makeConfig({
        setup: {
          indexes: [
            { name: 'idx_events_name', columns: ['name'] },
            { name: 'idx_unique_id', columns: ['id'], unique: true },
          ],
        },
      }),
      env,
      logger,
    });

    const indexSqls = harness.calls
      .filter((c) => c.kind === 'execute')
      .map((c) => c.sql ?? '')
      .filter((s) => s.includes('INDEX'));

    expect(indexSqls).toEqual(
      expect.arrayContaining([
        'CREATE INDEX IF NOT EXISTS idx_events_name ON events(name)',
        'CREATE UNIQUE INDEX IF NOT EXISTS idx_unique_id ON events(id)',
      ]),
    );
  });

  test('config.setup === false short-circuits with no SQL issued', async () => {
    const logger = createMockLogger();
    const harness = makeClientSpy();
    const env: Env = { client: harness.client };

    await setup({
      id: 'sqlite',
      config: makeConfig({ setup: false }),
      env,
      logger,
    });

    expect(harness.calls).toEqual([]);
  });

  test('config.setup === undefined short-circuits with no SQL issued', async () => {
    const logger = createMockLogger();
    const harness = makeClientSpy();
    const env: Env = { client: harness.client };

    await setup({
      id: 'sqlite',
      config: makeConfig({ setup: undefined }),
      env,
      logger,
    });

    expect(harness.calls).toEqual([]);
  });

  test('hard-fails when settings.sqlite.url is missing', async () => {
    const logger = createMockLogger();
    const harness = makeClientSpy();
    const env: Env = { client: harness.client };

    const config: Config = {
      settings: { sqlite: { url: '' } },
      setup: true,
    };

    await expect(setup({ id: 'sqlite', config, env, logger })).rejects.toThrow(
      /sqlite\.url/,
    );
  });

  test('refuses :memory: without an injected client', async () => {
    const config: Config = {
      settings: { sqlite: { url: ':memory:' } },
      setup: true,
    };

    await expect(
      setup({ id: 'sqlite', config, env: {}, logger: createMockLogger() }),
    ).rejects.toThrow('schema "auto"');
  });
});

describe('the table setup creates, on a real database', () => {
  /** The destination on `client`, pushing one event at a time. */
  async function flowOn(
    client: SqliteClient,
    settings: Settings,
    warnings: string[] = [],
  ) {
    const { collector } = await startFlow({
      logger: {
        level: 'WARN',
        handler: (level, message) => {
          if (level === Level.WARN) warnings.push(message);
        },
      },
      destinations: {
        sqlite: {
          code: destinationSQLite,
          config: { settings },
          env: { client },
        },
      },
    });
    return collector;
  }

  test('accepts a push into the table setup creates', async () => {
    const client = await createBetterSqliteClient(':memory:');
    const settings: Settings = { sqlite: { url: ':memory:' } };
    await setup({
      id: 'sqlite',
      config: { settings, setup: true },
      env: { client },
      logger: createMockLogger(),
    });
    const collector = await flowOn(client, settings);

    const result = await collector.push(getEvent('page view', { id: 'evt-1' }));

    expect(result.ok).toBe(true);
    expect(await client.query('SELECT event_id FROM events')).toEqual([
      { event_id: 'evt-1' },
    ]);
  });

  test('stores a redelivered event once', async () => {
    const client = await createBetterSqliteClient(':memory:');
    const collector = await flowOn(client, {
      sqlite: { url: ':memory:', schema: 'auto' },
    });
    const event = getEvent('page view', { id: 'evt-1' });

    expect((await collector.push(event)).ok).toBe(true);
    expect((await collector.push(event)).ok).toBe(true);
    expect(await client.query('SELECT count(*) AS n FROM events')).toEqual([
      { n: 1 },
    ]);
  });

  test('fails a push that conflicts on another unique index', async () => {
    const client = await createBetterSqliteClient(':memory:');
    const settings: Settings = { sqlite: { url: ':memory:' } };
    await setup({
      id: 'sqlite',
      config: {
        settings,
        setup: {
          indexes: [{ name: 'one_name', columns: ['name'], unique: true }],
        },
      },
      env: { client },
      logger: createMockLogger(),
    });
    const collector = await flowOn(client, settings);

    await collector.push(getEvent('page view', { id: 'evt-1' }));
    const result = await collector.push(getEvent('page view', { id: 'evt-2' }));

    expect(result.failed?.sqlite?.reason).toMatchObject({
      code: 'transport',
      retryable: false,
      message: 'SQLite INSERT failed',
    });
  });

  const drivers = [
    ['better-sqlite3', createBetterSqliteClient],
    ['libSQL', createLibsqlClient],
  ] as const;

  /** Pushes one event twice into `events`, its `event_id` as given. */
  async function redeliver(
    connect: (url: string) => Promise<SqliteClient>,
    eventId: string,
    index?: string,
  ) {
    const client = await connect(':memory:');
    const columns = CANONICAL_COLUMNS.map((name) =>
      name === 'event_id' ? eventId : name,
    );
    await client.execute(`CREATE TABLE events (${columns.join(', ')})`);
    if (index) await client.execute(index);
    const warnings: string[] = [];
    const collector = await flowOn(
      client,
      { sqlite: { url: ':memory:' } },
      warnings,
    );
    const event = getEvent('page view', { id: 'evt-1' });
    const results = [await collector.push(event), await collector.push(event)];
    const [{ n }] = await client.query('SELECT count(*) AS n FROM events');
    return { ok: results.map(({ ok }) => ok), rows: n, warnings };
  }

  describe.each(drivers)('on %s', (_, connect) => {
    test.each([
      ['a unique column', 'event_id TEXT UNIQUE', undefined],
      ['a primary key', 'event_id TEXT PRIMARY KEY', undefined],
      [
        'a unique index',
        'event_id TEXT',
        'CREATE UNIQUE INDEX by_id ON events(event_id)',
      ],
    ])('stores a redelivered event once with %s', async (_, column, index) => {
      expect(await redeliver(connect, column, index)).toEqual({
        ok: [true, true],
        rows: 1,
        warnings: [],
      });
    });

    test.each([
      ['no index', undefined],
      ['a plain index', 'CREATE INDEX by_id ON events(event_id)'],
      [
        'a partial unique index',
        "CREATE UNIQUE INDEX by_id ON events(event_id) WHERE name = 'x'",
      ],
      [
        'a unique index on two columns',
        'CREATE UNIQUE INDEX by_id ON events(event_id, created_at)',
      ],
      [
        'a unique index on a column and an expression',
        'CREATE UNIQUE INDEX by_id ON events(event_id, lower(created_at))',
      ],
    ])(
      'stores a redelivered event again with %s and warns once',
      async (_, index) => {
        const { ok, rows, warnings } = await redeliver(
          connect,
          'event_id TEXT, created_at',
          index,
        );
        expect({ ok, rows }).toEqual({ ok: [true, true], rows: 2 });
        expect(warnings).toEqual([
          expect.stringMatching(/"events".*duplicates.*CREATE UNIQUE INDEX/),
        ]);
      },
    );
  });

  test('stores the row and warns when the indexes cannot be read', async () => {
    const client = await createBetterSqliteClient(':memory:');
    const query = jest
      .fn(client.query)
      .mockImplementation((sql, args) =>
        sql.includes('index_list')
          ? Promise.reject(new Error('not authorized'))
          : client.query(sql, args),
      );
    const warnings: string[] = [];
    const collector = await flowOn(
      { ...client, query },
      { sqlite: { url: ':memory:', schema: 'auto' } },
      warnings,
    );

    const result = await collector.push(getEvent('page view', { id: 'evt-1' }));

    expect(result.ok).toBe(true);
    expect(await client.query('SELECT event_id FROM events')).toEqual([
      { event_id: 'evt-1' },
    ]);
    expect(warnings).toContainEqual(
      expect.stringMatching(/could not read the indexes.*"events"/),
    );
  });
});
