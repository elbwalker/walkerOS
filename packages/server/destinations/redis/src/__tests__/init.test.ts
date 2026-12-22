const mockRedisArgs: unknown[][] = [];

jest.mock('ioredis', () => ({
  __esModule: true,
  default: class {
    constructor(...args: unknown[]) {
      mockRedisArgs.push(args);
    }
    xadd() {
      return Promise.resolve('1700000100000-0');
    }
    pipeline() {
      return {
        xadd: () => this,
        exec: () => Promise.resolve([]),
      };
    }
    quit() {
      return Promise.resolve('OK');
    }
    on() {
      return this;
    }
  },
}));

import { inspect } from 'util';
import { createEvent, createMockContext } from '@walkeros/core';
import { destinationRedis } from '..';
import type {
  Env,
  RedisClientConstructor,
  RedisClientMock,
  RedisClientOptions,
  Settings,
  XaddArg,
} from '../types';

/**
 * A client that connects like ioredis: `connecting` at construction, then
 * after a macrotask `ready`, or `error` when `fails` is set. With
 * `lazyConnect` it waits in `wait` until `connect()`.
 */
function connectingEnv(fails?: Error): {
  env: Env;
  xadds: XaddArg[][];
  disconnected: () => boolean;
  /** The client's `error` event, as after a lost connection. */
  emit: (error: Error) => void;
} {
  const xadds: XaddArg[][] = [];
  let disconnected = false;
  let emit: (error: Error) => void = () => undefined;
  class ConnectingRedis implements RedisClientMock {
    status = 'connecting';
    private listeners: Record<string, ((...args: unknown[]) => void)[]> = {};
    constructor(...args: unknown[]) {
      emit = (error) => this.emit('error', error);
      if (args.some((arg) => (arg as RedisClientOptions)?.lazyConnect))
        this.status = 'wait';
      else this.open();
    }
    async connect(): Promise<void> {
      this.status = 'connecting';
      this.open();
    }
    private open(): void {
      setTimeout(() => {
        if (fails) return this.emit('error', fails);
        this.status = 'ready';
        this.emit('ready');
      }, 0);
    }
    private emit(event: string, ...args: unknown[]): void {
      for (const listener of this.listeners[event] ?? []) listener(...args);
    }
    on(event: string, listener: (...args: unknown[]) => void): this {
      (this.listeners[event] ??= []).push(listener);
      return this;
    }
    async xadd(...args: XaddArg[]): Promise<string | null> {
      // Without the offline queue, ioredis refuses a command before `ready`.
      if (this.status !== 'ready')
        throw new Error(
          "Stream isn't writeable and enableOfflineQueue options is false",
        );
      xadds.push(args);
      return '1700000100000-0';
    }
    pipeline(): never {
      throw new Error('not used');
    }
    async quit(): Promise<string> {
      return 'OK';
    }
    disconnect(): void {
      disconnected = true;
    }
  }
  const Client: RedisClientConstructor = ConnectingRedis;
  return {
    env: { Redis: { Client } },
    xadds,
    disconnected: () => disconnected,
    emit: (error) => emit(error),
  };
}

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

describe('init', () => {
  it('throws when streamKey is missing', async () => {
    const logger = makeLogger();

    await expect(
      destinationRedis.init!({
        config: { settings: { redis: {} } },
        logger,
        id: 'test',
      } as never),
    ).rejects.toThrow('streamKey');
  });

  it('creates a client on valid config', async () => {
    const logger = makeLogger();
    const result = await destinationRedis.init!({
      config: {
        settings: {
          redis: {
            streamKey: 'walkeros:events',
            url: 'redis://localhost:6379',
          },
        },
      },
      logger,
      id: 'test',
    } as never);

    const settings = (result as { settings: Settings }).settings;
    expect(settings.redis._client).toBeDefined();
    expect(settings.redis._ownedClient).toBe(true);
  });

  it('uses options when url is not provided', async () => {
    const logger = makeLogger();
    const result = await destinationRedis.init!({
      config: {
        settings: {
          redis: {
            streamKey: 'walkeros:events',
            options: { host: 'localhost', port: 6379 },
          },
        },
      },
      logger,
      id: 'test',
    } as never);

    const settings = (result as { settings: Settings }).settings;
    expect(settings.redis._client).toBeDefined();
  });

  it('preserves pre-wired client without creating a new one', async () => {
    const logger = makeLogger();
    const preWired: RedisClientMock = {
      xadd: () => Promise.resolve('0-0'),
      pipeline: () => ({
        xadd: function () {
          return this;
        },
        exec: () => Promise.resolve([]),
      }),
      quit: () => Promise.resolve('OK'),
    };

    const result = await destinationRedis.init!({
      config: {
        settings: {
          redis: { streamKey: 'walkeros:events', _client: preWired },
        },
      },
      logger,
      id: 'test',
    } as never);

    const settings = (result as { settings: Settings }).settings;
    expect(settings.redis._client).toBe(preWired);
    expect(settings.redis._ownedClient).toBeUndefined();
  });

  const budgetOptions = {
    commandTimeout: 2500,
    maxRetriesPerRequest: 2,
    enableOfflineQueue: false,
    autoResendUnfulfilledCommands: false,
  };

  it.each([
    [10000, { ...budgetOptions }],
    [4000, { ...budgetOptions, commandTimeout: 1000 }],
  ])(
    'fails a command inside config.timeout %i and never sends it later',
    async (timeout, expected) => {
      mockRedisArgs.length = 0;
      await destinationRedis.init!({
        config: {
          timeout,
          settings: {
            redis: {
              streamKey: 'walkeros:events',
              options: { host: 'localhost', port: 6379 },
            },
          },
        },
        logger: makeLogger(),
        id: 'test',
      } as never);

      expect(mockRedisArgs[0]).toEqual([
        { ...expected, host: 'localhost', port: 6379 },
      ]);
    },
  );

  it('passes the retry options next to a url', async () => {
    mockRedisArgs.length = 0;
    await destinationRedis.init!({
      config: {
        settings: {
          redis: {
            streamKey: 'walkeros:events',
            url: 'redis://localhost:6379',
          },
        },
      },
      logger: makeLogger(),
      id: 'test',
    } as never);

    expect(mockRedisArgs[0]).toEqual(['redis://localhost:6379', budgetOptions]);
  });

  it('passes url and options together to ioredis', async () => {
    mockRedisArgs.length = 0;
    await destinationRedis.init!({
      config: {
        settings: {
          redis: {
            streamKey: 'walkeros:events',
            url: 'redis://localhost:6379',
            options: { keyPrefix: 'app:', commandTimeout: 50 },
          },
        },
      },
      logger: makeLogger(),
      id: 'test',
    } as never);

    expect(mockRedisArgs[0]).toEqual([
      'redis://localhost:6379',
      { ...budgetOptions, keyPrefix: 'app:', commandTimeout: 50 },
    ]);
  });

  it.each([
    ['rediss', false, true],
    ['rediss', { servername: 'redis' }, { servername: 'redis' }],
    ['redis', false, false],
  ])(
    'keeps the TLS a url asks for (%s url, options.tls %j)',
    async (scheme, tls, expected) => {
      mockRedisArgs.length = 0;
      await destinationRedis.init({
        ...createMockContext({ id: 'test' }),
        config: {
          settings: {
            redis: {
              streamKey: 'walkeros:events',
              url: `${scheme}://redis:6380`,
              options: { tls },
            },
          },
        },
      });

      expect(mockRedisArgs[0][1]).toMatchObject({ tls: expected });
    },
  );

  it('lets a set option win', async () => {
    mockRedisArgs.length = 0;
    await destinationRedis.init!({
      config: {
        settings: {
          redis: {
            streamKey: 'walkeros:events',
            options: { commandTimeout: 50 },
          },
        },
      },
      logger: makeLogger(),
      id: 'test',
    } as never);

    expect(mockRedisArgs[0]).toEqual([
      { ...budgetOptions, commandTimeout: 50 },
    ]);
  });

  it('delivers the first push after init', async () => {
    const { env, xadds } = connectingEnv();
    const config = await destinationRedis.init!({
      config: { settings: { redis: { streamKey: 'walkeros:events' } } },
      env,
      logger: makeLogger(),
      id: 'test',
    } as never);
    if (!config) throw new Error('init returned no config');

    await destinationRedis.push(
      createEvent(),
      createMockContext({ config, id: 'test' }) as never,
    );

    expect(xadds).toHaveLength(1);
    expect(xadds[0][0]).toBe('walkeros:events');
  });

  it('connects a client the operator set to lazyConnect, so the first push is delivered', async () => {
    const { env, xadds } = connectingEnv();
    const config = await destinationRedis.init!({
      config: {
        settings: {
          redis: {
            streamKey: 'walkeros:events',
            options: { lazyConnect: true },
          },
        },
      },
      env,
      logger: makeLogger(),
      id: 'test',
    } as never);
    if (!config) throw new Error('init returned no config');

    await destinationRedis.push(
      createEvent(),
      createMockContext({ config, id: 'test' }) as never,
    );

    expect(xadds).toHaveLength(1);
  });

  it('fails init as a retryable transport failure when the connection fails before ready', async () => {
    const { env, disconnected } = connectingEnv(new Error('ECONNREFUSED'));
    const reportError = jest.fn();

    await expect(
      destinationRedis.init!({
        config: { settings: { redis: { streamKey: 'walkeros:events' } } },
        env,
        reportError,
        logger: makeLogger(),
        id: 'test',
      } as never),
    ).rejects.toMatchObject({ code: 'transport', retryable: true });
    expect(disconnected()).toBe(true);
    // The failed init is the one report.
    expect(reportError).not.toHaveBeenCalled();
  });
});

describe('credentials in the settings', () => {
  /** What init rejects with, for a client env. */
  const initFailure = (env: Env, redis: Partial<Settings['redis']>) =>
    Promise.resolve(
      destinationRedis.init({
        ...createMockContext({ id: 'test', env }),
        config: { settings: { redis: { streamKey: 's', ...redis } } },
      }),
    ).then(
      () => undefined,
      (error: unknown) => error,
    );

  it('refuses a url it cannot read without quoting it', async () => {
    // As ioredis reads a url: Node keeps the refused text on `input`.
    class ParsingRedis implements RedisClientMock {
      constructor(url: string | RedisClientOptions) {
        new URL(String(url));
      }
      xadd = async () => null;
      pipeline(): never {
        throw new Error('not used');
      }
      quit = async () => 'OK';
    }

    const error = await initFailure(
      { Redis: { Client: ParsingRedis } },
      { url: 'redis://svc-user:s3cret@redis:notaport' },
    );

    expect(error).toMatchObject({
      name: 'StepError',
      code: 'config',
      retryable: false,
      message: 'Redis client refused settings.redis.url or redis.options',
    });
    expect(inspect(error, { depth: null })).not.toMatch(/svc-user|s3cret/);
  });

  it('fails a refused login by its reply, without the AUTH command', async () => {
    const refused = Object.assign(
      new Error('WRONGPASS invalid username-password pair'),
      {
        name: 'ReplyError',
        command: { name: 'auth', args: ['svc-user', 's3cret'] },
      },
    );

    const error = await initFailure(connectingEnv(refused).env, {});

    expect(error).toMatchObject({
      code: 'transport',
      message: 'Redis connection failed (WRONGPASS)',
      retryable: false,
    });
    expect(inspect(error, { depth: null })).not.toMatch(/svc-user|s3cret/);
  });

  it('reports a lost connection by its kind only', async () => {
    const { env, emit } = connectingEnv();
    const reportError = jest.fn();
    await destinationRedis.init({
      ...createMockContext({ id: 'test', env }),
      reportError,
      config: { settings: { redis: { streamKey: 's' } } },
    });

    emit(
      Object.assign(new Error('connect ECONNREFUSED 127.0.0.1:6379'), {
        code: 'ECONNREFUSED',
      }),
    );
    emit(new Error('Ready check failed: NOPERM User svc-user has no'));

    expect(reportError.mock.calls.map(([error]) => error.message)).toEqual([
      'Redis connection failed (ECONNREFUSED)',
      'Redis connection failed',
    ]);
    expect(inspect(reportError.mock.calls, { depth: null })).not.toMatch(
      /svc-user/,
    );
  });
});

describe('destroy', () => {
  it('calls quit on owned client and clears the reference', async () => {
    const quit = jest.fn().mockResolvedValue('OK');
    const settings: Settings = {
      redis: {
        streamKey: 'walkeros:events',
        _client: {
          xadd: () => Promise.resolve('0-0'),
          pipeline: () => ({
            xadd: function () {
              return this;
            },
            exec: () => Promise.resolve([]),
          }),
          quit,
        },
        _ownedClient: true,
      },
    };

    await destinationRedis.destroy!({ config: { settings } } as never);

    expect(quit).toHaveBeenCalledTimes(1);
    expect(settings.redis._client).toBeUndefined();
    expect(settings.redis._ownedClient).toBeUndefined();
  });

  it('does not close user-provided client', async () => {
    const quit = jest.fn().mockResolvedValue('OK');
    const settings: Settings = {
      redis: {
        streamKey: 'walkeros:events',
        _client: {
          xadd: () => Promise.resolve('0-0'),
          pipeline: () => ({
            xadd: function () {
              return this;
            },
            exec: () => Promise.resolve([]),
          }),
          quit,
        },
        _ownedClient: false,
      },
    };

    await destinationRedis.destroy!({ config: { settings } } as never);

    expect(quit).not.toHaveBeenCalled();
  });

  it('does nothing when no client exists', async () => {
    const settings: Settings = {
      redis: { streamKey: 'walkeros:events' },
    };
    await destinationRedis.destroy!({ config: { settings } } as never);
  });
});
