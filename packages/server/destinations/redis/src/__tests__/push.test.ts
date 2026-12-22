import type { WalkerOS } from '@walkeros/core';
import { inspect } from 'node:util';
import { getEvent } from '@walkeros/core';
import { startFlow } from '@walkeros/collector';
import { destinationRedis } from '..';
import type { Env, RedisClientMock, RedisSettings, XaddArg } from '../types';

/** A collector with the Redis destination on a client whose XADD is `xadd`. */
async function redisFlow(
  xadd: RedisClientMock['xadd'],
  settings: Partial<RedisSettings> = {},
) {
  class Client implements RedisClientMock {
    xadd = xadd;
    pipeline(): never {
      throw new Error('not used');
    }
    async quit() {
      return 'OK';
    }
  }
  const env: Env = { Redis: { Client } };
  const { collector } = await startFlow({
    logger: { level: 'ERROR', handler: () => undefined },
    destinations: {
      redis: {
        code: destinationRedis,
        config: {
          settings: { redis: { streamKey: 'walkeros:events', ...settings } },
        },
        env,
      },
    },
  });
  return async (event: WalkerOS.DeepPartialEvent) =>
    (await collector.push(event)).failed?.redis?.reason;
}

/** What a failed push answers in full, its error included. */
async function failureOf(error: Error) {
  const { collector } = await startFlow({
    logger: { level: 'ERROR', handler: () => undefined },
    destinations: {
      redis: {
        code: destinationRedis,
        config: { settings: { redis: { streamKey: 'walkeros:events' } } },
        env: {
          Redis: {
            Client: class implements RedisClientMock {
              xadd = () => Promise.reject(error);
              pipeline(): never {
                throw new Error('not used');
              }
              async quit() {
                return 'OK';
              }
            },
          },
        },
      },
    },
  });
  const result = await collector.push(getEvent('page view'));
  return inspect([result, collector.destinations.redis.dlq], { depth: null });
}

/** An error reply as ioredis raises it: the server's text and the command. */
class ReplyError extends Error {
  name = 'ReplyError';
  command = { name: 'xadd', args: ['walkeros:events'] };
}

it.each([
  [
    new ReplyError(
      'WRONGTYPE Operation against a key holding the wrong kind of value',
    ),
    'Redis XADD failed (WRONGTYPE)',
    false,
  ],
  [
    new ReplyError(
      'ERR Invalid stream ID specified as stream command argument',
    ),
    'Redis XADD failed (ERR)',
    false,
  ],
  [
    new ReplyError('LOADING Redis is loading the dataset in memory'),
    'Redis XADD failed (LOADING)',
    true,
  ],
  [
    new ReplyError(
      "NOPERM User svc-user has no permissions to run the 'xadd' command",
    ),
    'Redis XADD failed (NOPERM)',
    false,
  ],
  [
    new ReplyError('NOAUTH Authentication required.'),
    'Redis XADD failed (NOAUTH)',
    false,
  ],
  [
    new ReplyError('MOVED 3999 10.0.0.2:6379'),
    'Redis XADD failed (MOVED)',
    false,
  ],
  [new ReplyError('a reply without a kind'), 'Redis XADD failed', true],
  [new Error('Connection is closed.'), 'Redis XADD failed', true],
])(
  'reports a failed XADD by its reply (%s)',
  async (error, message, retryable) => {
    const push = await redisFlow(() => Promise.reject(error));

    expect(await push(getEvent('page view'))).toEqual({
      code: 'transport',
      message,
      retryable,
    });
  },
);

it.each([
  [
    'with a producerId',
    { producerId: 'walkeros-1' },
    'evt-1',
    ['IDMP', 'walkeros-1', 'evt-1', '*'],
  ],
  [
    'before MAXLEN',
    { producerId: 'walkeros-1', maxLen: 100 },
    'evt-1',
    ['IDMP', 'walkeros-1', 'evt-1', 'MAXLEN', '~', 100, '*'],
  ],
  ['never without a producerId', {}, 'evt-1', ['*']],
])('sends the event id as IDMP %s', async (_, settings, id, expected) => {
  const xadds: XaddArg[][] = [];
  const push = await redisFlow(async (...args) => {
    xadds.push(args);
    return '1700000100000-0';
  }, settings);

  await push(getEvent('page view', { id }));

  expect(xadds.map((args) => args.slice(0, -2))).toEqual([
    ['walkeros:events', ...expected],
  ]);
});

// With an offline queue ioredis rejects a waiting XADD with the AUTH error.
it('keeps the login of a refused AUTH out of the push result and the queue', async () => {
  const error = Object.assign(
    new ReplyError(
      'WRONGPASS invalid username-password pair or user is disabled.',
    ),
    { command: { name: 'auth', args: ['svc-user', 's3cret'] } },
  );

  const failure = await failureOf(error);

  expect(failure).toContain('Redis XADD failed (WRONGPASS)');
  expect(failure).not.toMatch(/svc-user|s3cret/);
});
