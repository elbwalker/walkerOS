import type { WalkerOS } from '@walkeros/core';
import {
  createEvent,
  createMockContext,
  createMockLogger,
  getEvent,
} from '@walkeros/core';
import { startFlow } from '@walkeros/collector';
import { destinationSQLite } from '..';
import { createBetterSqliteClient } from '../drivers';
import type { Settings, SqliteClient, SqliteClientFactory } from '../types';

function makeLogger() {
  return {
    log: jest.fn(),
    info: jest.fn(),
    warn: jest.fn(),
    error: jest.fn(),
    debug: jest.fn(),
    throw: jest.fn((msg: string) => {
      throw new Error(msg);
    }),
  };
}

function makeClientSpy(): {
  client: SqliteClient;
  calls: Array<{ kind: string; sql?: string; args?: ReadonlyArray<unknown> }>;
} {
  const calls: Array<{
    kind: string;
    sql?: string;
    args?: ReadonlyArray<unknown>;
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
    async query() {
      return [];
    },
    async close() {
      calls.push({ kind: 'close' });
    },
  };
  return { client, calls };
}

/** The first push, which checks the table. */
function firstPush(config: Awaited<ReturnType<typeof initOf>>) {
  if (!config) throw new Error('init returned no config');
  return destinationSQLite.push(
    createEvent({ name: 'page view' }),
    createMockContext({ config, id: 'sqlite' }),
  );
}

/** The init the tests call, for the type of its result. */
const initOf = destinationSQLite.init;

describe('init', () => {
  it('stays offline: no query and no statement', async () => {
    const { client, calls } = makeClientSpy();
    const query = jest.fn(client.query);
    client.query = query;

    await initOf({
      config: { settings: { sqlite: { url: ':memory:', schema: 'auto' } } },
      env: { client },
      logger: createMockLogger(),
      id: 'test',
      collector: createMockContext().collector,
    });

    expect(calls).toEqual([]);
    expect(query).not.toHaveBeenCalled();
  });

  it('throws when url is missing', async () => {
    const logger = makeLogger();
    await expect(
      destinationSQLite.init({
        config: { settings: { sqlite: {} } },
        logger,
        id: 'test',
      } as never),
    ).rejects.toThrow('sqlite.url');
  });

  it('throws when schema=manual without mapping (legacy path) and emits deprecation WARN', async () => {
    const logger = makeLogger();
    await expect(
      destinationSQLite.init({
        config: {
          settings: { sqlite: { url: ':memory:', schema: 'manual' } },
        },
        logger,
        id: 'test',
      } as never),
    ).rejects.toThrow('manual');
    expect(logger.warn).toHaveBeenCalledWith(
      expect.stringContaining('config.settings.sqlite.schema is deprecated'),
    );
  });

  it('uses env.client when provided (legacy schema=auto) and does not mark it owned', async () => {
    const logger = makeLogger();
    const { client, calls } = makeClientSpy();

    const result = await destinationSQLite.init({
      config: { settings: { sqlite: { url: ':memory:', schema: 'auto' } } },
      env: { client },
      logger,
      id: 'test',
    } as never);

    const settings = (result as { settings: Settings }).settings;
    expect(settings.sqlite._client).toBe(client);
    expect(settings.sqlite._ownedClient).toBe(false);

    await firstPush(result);
    expect(calls[0].kind).toBe('execute');
    expect(calls[0].sql).toMatch(/^CREATE TABLE IF NOT EXISTS events/);
    expect(calls.some((c) => c.sql?.startsWith('INSERT INTO events'))).toBe(
      true,
    );
    expect(logger.warn).toHaveBeenCalledWith(
      expect.stringContaining('config.settings.sqlite.schema is deprecated'),
    );
  });

  it('uses env.SqliteDriver factory when provided (legacy schema=auto)', async () => {
    const logger = makeLogger();
    const { client } = makeClientSpy();
    const factory: SqliteClientFactory = jest.fn(() => Promise.resolve(client));

    const result = await destinationSQLite.init({
      config: {
        settings: {
          sqlite: {
            url: 'libsql://example.turso.io',
            authToken: 'tk',
            schema: 'auto',
          },
        },
      },
      env: { SqliteDriver: factory },
      logger,
      id: 'test',
    } as never);

    expect(factory).toHaveBeenCalledWith('libsql://example.turso.io', 'tk');
    const settings = (result as { settings: Settings }).settings;
    expect(settings.sqlite._client).toBe(client);
    expect(settings.sqlite._ownedClient).toBe(true);
  });

  it('skips CREATE TABLE when schema=manual (legacy path) and emits deprecation WARN', async () => {
    const logger = makeLogger();
    const { client, calls } = makeClientSpy();

    const result = await destinationSQLite.init({
      config: {
        settings: { sqlite: { url: ':memory:', schema: 'manual' } },
        mapping: { page: { view: { name: 'ok' } } },
      },
      env: { client },
      logger,
      id: 'test',
    } as never);
    await firstPush(result);

    // No CREATE TABLE under schema=manual, and no table probe either.
    const tableCreate = calls.find(
      (c) => c.kind === 'execute' && (c.sql ?? '').startsWith('CREATE TABLE'),
    );
    expect(tableCreate).toBeUndefined();
    expect(calls.some((c) => c.sql?.startsWith('INSERT INTO events'))).toBe(
      true,
    );
    expect(logger.warn).toHaveBeenCalledWith(
      expect.stringContaining('config.settings.sqlite.schema is deprecated'),
    );
  });

  it('does NOT auto-create when setup is unset and table missing; hard-fails with setup hint', async () => {
    const { client } = makeClientSpy();
    // Default makeClientSpy.query returns [], so tableExists -> false.

    const result = await initOf({
      config: { settings: { sqlite: { url: './events.db' } } },
      env: { client },
      logger: createMockLogger(),
      id: 'sqlite',
      collector: createMockContext().collector,
    });

    await expect(firstPush(result)).rejects.toMatchObject({
      name: 'StepError',
      code: 'config',
      message: expect.stringMatching(
        /SQLite table "events" not found.*walkeros setup destination\.sqlite/,
      ),
    });
  });

  it('leaves the setup hint out for an in-memory database', async () => {
    const result = await initOf({
      config: { settings: { sqlite: { url: ':memory:' } } },
      env: { client: makeClientSpy().client },
      logger: createMockLogger(),
      id: 'sqlite',
      collector: createMockContext().collector,
    });

    await expect(firstPush(result)).rejects.toMatchObject({
      code: 'config',
      message: 'SQLite table "events" not found in :memory:.',
    });
  });

  const canary = 'sqlite-kit-canary';
  it.each(
    [false, true].flatMap((ruleTable) =>
      [
        [
          `libsql://db.example.turso.io?authToken=${canary}`,
          'libsql://db.example.turso.io',
        ],
        [
          `https://user:${canary}@db.example.com/v1`,
          'https://db.example.com/v1',
        ],
        ['./events.db', './events.db'],
      ].map(([url, name]) => ({ ruleTable, url, name })),
    ),
  )(
    'names the database without its credential when the table is missing ($url, rule table $ruleTable)',
    async ({ ruleTable, url, name }) => {
      const lines: unknown[] = [];
      const { collector } = await startFlow({
        logger: {
          level: 'DEBUG',
          handler: (...line) => lines.push(line),
        },
        destinations: {
          sqlite: {
            code: destinationSQLite,
            config: {
              settings: { sqlite: { url } },
              ...(ruleTable && {
                mapping: { page: { view: { settings: { table: 'orders' } } } },
              }),
            },
            env: { client: makeClientSpy().client },
          },
        },
      });

      const result = await collector.push(getEvent('page view'));

      const message = result.failed?.sqlite?.reason?.message;
      expect(message).toContain(`not found in ${name}.`);
      expect(JSON.stringify([message, lines])).not.toContain(canary);
      await collector.command('shutdown');
    },
  );

  it('does NOT auto-create when setup: true is configured (table created by setup, not init)', async () => {
    const logger = makeLogger();
    const { client, calls } = makeClientSpy();

    // Stub query to report the table exists so init() does not hard-fail.
    client.query = async (sql: string) => {
      if (sql.includes('sqlite_master')) {
        return [{ name: 'events' }];
      }
      return [];
    };

    const result = await destinationSQLite.init({
      config: {
        settings: { sqlite: { url: ':memory:' } },
        setup: true,
      },
      env: { client },
      logger,
      id: 'sqlite',
    } as never);
    await firstPush(result);

    const tableCreate = calls.find(
      (c) => c.kind === 'execute' && (c.sql ?? '').startsWith('CREATE TABLE'),
    );
    expect(tableCreate).toBeUndefined();
    expect(calls.some((c) => c.sql?.startsWith('INSERT INTO events'))).toBe(
      true,
    );
  });

  it('reuses pre-wired _client without creating a new one', async () => {
    const logger = makeLogger();
    const { client } = makeClientSpy();

    const result = await destinationSQLite.init({
      config: {
        settings: { sqlite: { url: ':memory:', _client: client } },
      },
      env: {},
      logger,
      id: 'test',
    } as never);

    const settings = (result as { settings: Settings }).settings;
    expect(settings.sqlite._client).toBe(client);
  });
});

describe('destroy', () => {
  it('closes an owned client and clears references', async () => {
    const close = jest.fn().mockResolvedValue(undefined);
    const settings: Settings = {
      sqlite: {
        url: ':memory:',
        _client: {
          execute: () => Promise.resolve(),
          prepare: () => () => Promise.resolve(),
          query: () => Promise.resolve([]),
          close,
        },
        _ownedClient: true,
      },
    };

    await destinationSQLite.destroy!({ config: { settings } } as never);
    expect(close).toHaveBeenCalledTimes(1);
    expect(settings.sqlite._client).toBeUndefined();
    expect(settings.sqlite._ownedClient).toBeUndefined();
  });

  it('does not close a user-provided client', async () => {
    const close = jest.fn().mockResolvedValue(undefined);
    const settings: Settings = {
      sqlite: {
        url: ':memory:',
        _client: {
          execute: () => Promise.resolve(),
          prepare: () => () => Promise.resolve(),
          query: () => Promise.resolve([]),
          close,
        },
        _ownedClient: false,
      },
    };

    await destinationSQLite.destroy!({ config: { settings } } as never);
    expect(close).not.toHaveBeenCalled();
  });
});

describe('push error handling', () => {
  it('fails the push on an insert failure, without a log line of its own', async () => {
    const logger = makeLogger();
    const failingClient: SqliteClient = {
      execute: () => Promise.reject(new Error('disk I/O error')),
      prepare: () => () => Promise.resolve(),
      // Report the table exists so init() succeeds and we can exercise push().
      query: () => Promise.resolve([{ name: 'events' }]),
      close: () => Promise.resolve(),
    };

    const initResult = await destinationSQLite.init({
      config: {
        settings: { sqlite: { url: ':memory:' } },
        setup: true,
      },
      env: { client: failingClient },
      logger,
      id: 'test',
    } as never);

    const config = initResult as { settings: Settings };

    await expect(
      destinationSQLite.push(
        {
          name: 'page view',
          entity: 'page',
          action: 'view',
          id: 'evt-x',
          timestamp: 1,
        } as never,
        { config, logger, id: 'test' } as never,
      ),
    ).rejects.toMatchObject({
      name: 'StepError',
      code: 'transport',
      message: 'SQLite INSERT failed',
    });

    expect(logger.error).not.toHaveBeenCalled();
  });

  /** A client whose database holds only the events table. */
  function eventsOnly(run: () => Promise<void>): SqliteClient {
    return {
      execute: run,
      prepare: () => () => Promise.resolve(),
      query: (_sql, args) =>
        Promise.resolve(args?.[0] === 'events' ? [{ name: 'events' }] : []),
      close: () => Promise.resolve(),
    };
  }

  it('fails a constraint violation as not retryable', async () => {
    const violation = Object.assign(new Error('UNIQUE constraint failed'), {
      code: 'SQLITE_CONSTRAINT_UNIQUE',
    });
    const config = await initOf({
      config: { settings: { sqlite: { url: ':memory:' } } },
      env: { client: eventsOnly(() => Promise.reject(violation)) },
      logger: createMockLogger(),
      id: 'sqlite',
      collector: createMockContext().collector,
    });
    await expect(firstPush(config)).rejects.toMatchObject({
      code: 'transport',
      retryable: false,
      cause: violation,
    });
  });

  const refused = (fields: object) =>
    Object.assign(new Error('refused'), fields);
  it.each([
    ['SQLITE_ERROR', refused({ code: 'SQLITE_ERROR' }), false, undefined],
    ['SQLITE_READONLY', refused({ code: 'SQLITE_READONLY' }), false, undefined],
    ['a TypeError', new TypeError('bad value'), false, undefined],
    ['SQLITE_BUSY', refused({ code: 'SQLITE_BUSY' }), true, undefined],
    [
      'SQLITE_IOERR_WRITE',
      refused({ code: 'SQLITE_IOERR_WRITE' }),
      true,
      undefined,
    ],
    ['status 401', refused({ cause: { status: 401 } }), false, 401],
    ['status 503', refused({ cause: { status: 503 } }), true, 503],
  ])(
    'reports a failed insert retryable only when a retry can succeed (%s)',
    async (_, error, retryable, status) => {
      const config = await initOf({
        config: { settings: { sqlite: { url: ':memory:' } } },
        env: { client: eventsOnly(() => Promise.reject(error)) },
        logger: createMockLogger(),
        id: 'sqlite',
        collector: createMockContext().collector,
      });

      await expect(firstPush(config)).rejects.toMatchObject({
        code: 'transport',
        retryable,
        status,
      });
    },
  );

  it('fails a missing rule table with config', async () => {
    const config = await initOf({
      config: { settings: { sqlite: { url: ':memory:' } } },
      env: { client: eventsOnly(() => Promise.resolve()) },
      logger: createMockLogger(),
      id: 'sqlite',
      collector: createMockContext().collector,
    });
    if (!config) throw new Error('init returned no config');
    await expect(
      destinationSQLite.push(
        createEvent({ name: 'page view' }),
        createMockContext({
          config,
          id: 'sqlite',
          rule: { settings: { table: 'orders' } },
        }),
      ),
    ).rejects.toMatchObject({
      code: 'config',
      message: expect.stringContaining('"orders"'),
    });
  });
});

describe('rows on a real better-sqlite3 database', () => {
  /** An in-memory database holding `events`, with the destination on it. */
  async function onEvents(columns: string) {
    const client = await createBetterSqliteClient(':memory:');
    await client.execute(`CREATE TABLE events (${columns})`);
    const config = await initOf({
      config: { settings: { sqlite: { url: ':memory:' } } },
      env: { client },
      logger: createMockLogger(),
      id: 'sqlite',
      collector: createMockContext().collector,
    });
    if (!config) throw new Error('init returned no config');
    const push = (event: WalkerOS.Event, rule: object, data?: unknown) =>
      destinationSQLite.push(
        event,
        createMockContext({ config, id: 'sqlite', rule, data }),
      );
    return { client, push };
  }

  it('leaves a removed field out of the event row', async () => {
    const { client, push } = await onEvents(
      'timestamp, event_id, name, entity, action, session_id, user_id, ' +
        'page_url, page_title, referrer_url, data, globals, consent',
    );
    const event = getEvent('product view', {
      user: { id: 'person-id-1', email: 'person@example.com' },
    });

    // The canonical row carries user.id, never user.email.
    await push(event, { remove: ['user.email', 'user.id'] });

    const rows = JSON.stringify(await client.query('SELECT * FROM events'));
    expect(rows).toContain(event.id);
    expect(rows).not.toContain('person-id-1');
    expect(rows).not.toContain('person@example.com');
  });

  it('writes a mapped key that is an SQL keyword', async () => {
    const { client, push } = await onEvents('"order" TEXT, name TEXT');

    await push(
      getEvent('order complete'),
      { data: 'data' },
      {
        order: 'o-1',
        name: 'order complete',
      },
    );

    expect(await client.query('SELECT "order", name FROM events')).toEqual([
      { order: 'o-1', name: 'order complete' },
    ]);
  });

  it.each([
    ['a column the table lacks', { name: 'secret-value', nope: 'x' }, 'nope'],
    [
      'a boolean the driver cannot bind',
      { name: 'secret-value', flag: true },
      'flag',
    ],
  ])(
    'fails %s with mapping, not retryable, naming the column',
    async (_, data, column) => {
      const { push } = await onEvents('name TEXT, flag INTEGER');

      const failure = push(getEvent('page view'), { data: 'data' }, data);

      await expect(failure).rejects.toMatchObject({
        code: 'mapping',
        retryable: false,
        message: expect.stringContaining(`"${column}"`),
      });
      await expect(failure).rejects.not.toMatchObject({
        message: expect.stringContaining('secret-value'),
      });
    },
  );
});
