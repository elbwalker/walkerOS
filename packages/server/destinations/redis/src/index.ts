import type {
  Destination,
  RedisClientMock,
  RedisClientConstructor,
  RedisClientOptions,
} from './types';
import { StepError } from '@walkeros/core';
import { retryBudget } from '@walkeros/server-core';
import { getConfig, isRedisEnv } from './config';
import { errorKind, push, retryableKind } from './push';

// Types re-export
export * as DestinationRedis from './types';

/**
 * A failed connection by its kind only: ioredis keeps the AUTH command, its
 * password included, on the error, and a reply's text can name the user.
 */
function connectionFailed(error: unknown): StepError {
  const kind = errorKind(error);
  return new StepError(`Redis connection failed${kind ? ` (${kind})` : ''}`, {
    code: 'transport',
    retryable: retryableKind(kind),
  });
}

export const destinationRedis: Destination = {
  type: 'redis',

  config: {},

  async init({ config: partialConfig, env, reportError }) {
    const config = getConfig(partialConfig);
    const redis = config.settings.redis;

    // Skip creation if a client has already been wired in (testing).
    if (redis._client) return config;

    let Constructor: RedisClientConstructor | undefined;

    // Prefer env-injected constructor (testing, dependency injection).
    if (isRedisEnv(env)) Constructor = env.Redis?.Client;

    // Production path: load real ioredis SDK.
    if (!Constructor) {
      try {
        // Use dynamic require to allow tests to mock via jest.mock('ioredis').
        const ioredis = require('ioredis') as {
          default?: RedisClientConstructor;
          Redis?: RedisClientConstructor;
        };
        // ioredis exports the class as default (ESM) and as named Redis export.
        Constructor = ioredis.default ?? ioredis.Redis;
      } catch (err) {
        throw new StepError('Failed to load ioredis', {
          code: 'not-ready',
          cause: err,
        });
      }
    }

    if (!Constructor)
      throw new StepError('ioredis constructor not found', {
        code: 'not-ready',
      });

    // A command ends within config.timeout: a quarter of it, then it fails.
    // Nothing waits in a queue or is sent again after its push failed: no
    // offline queue, no resend of unanswered commands at a reconnect. A value
    // set in redis.options wins.
    const budget = retryBudget(partialConfig.timeout);
    const options: RedisClientOptions = {
      commandTimeout: budget.attempt,
      maxRetriesPerRequest: budget.retries,
      enableOfflineQueue: false,
      autoResendUnfulfilledCommands: false,
      ...redis.options,
    };
    // ioredis would let `tls: false` send a rediss url's login in clear text.
    if (redis.url?.startsWith('rediss://') && !options.tls) options.tls = true;
    let client: RedisClientMock;
    try {
      client = redis.url
        ? new Constructor(redis.url, options)
        : new Constructor(options);
    } catch (err) {
      // The error of a url Node cannot read keeps it, password included.
      throw new StepError(
        'Redis client refused settings.redis.url or redis.options',
        { code: 'config', cause: redis.url ? undefined : err },
      );
    }

    // Without the offline queue a command before `ready` fails: wait for it.
    // A failed connection is a network failure, retryable as any other, and
    // the next push's init connects anew.
    if (client.status && client.status !== 'ready') {
      try {
        await new Promise((resolve, reject) => {
          client.on?.('ready', resolve);
          client.on?.('error', reject);
          // An operator's lazyConnect leaves the client in `wait`.
          if (client.status === 'wait') client.connect?.().catch(reject);
        });
      } catch (err) {
        client.disconnect?.();
        throw connectionFailed(err);
      }
    }

    // ioredis reports a lost connection as an `error` event; without a
    // listener it is unhandled. A failed XADD still fails its own push.
    client.on?.('error', (err) => reportError?.(connectionFailed(err)));

    redis._client = client;
    redis._ownedClient = true;

    return config;
  },

  async push(event, context) {
    return await push(event, context);
  },

  async destroy({ config }) {
    const redis = config?.settings?.redis;
    if (!redis) return;

    const client = redis._client;
    // Only close clients the destination created (not user-provided)
    if (client && redis._ownedClient) {
      try {
        // A client that is not connected would queue QUIT behind its unsent
        // commands and never answer: close it at once instead.
        if (client.status && client.status !== 'ready' && client.disconnect)
          client.disconnect();
        else await client.quit();
      } finally {
        redis._client = undefined;
        redis._ownedClient = undefined;
      }
    }
  },
};

export default destinationRedis;
