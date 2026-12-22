import { getEvent, isObject } from '@walkeros/core';
import { startFlow } from '@walkeros/collector';
import { expectSimulationResolves } from '@walkeros/core/dev';
import { destinationRedis } from '..';
import { examples } from '../dev';
import type {
  Env,
  RedisClientConstructor,
  RedisClientMock,
  RedisPipelineMock,
  XaddArg,
} from '../types';

type CallRecord = [string, ...unknown[]];

/**
 * Recording Env -- wraps a mock ioredis constructor whose xadd appends to a
 * shared call log as ['client.xadd', XaddArg[]].
 */
function spyEnv(): { env: Env; collected: () => CallRecord[] } {
  const calls: CallRecord[] = [];

  class RecordingRedis implements RedisClientMock {
    constructor(_urlOrOptions: unknown) {}
    async xadd(...args: XaddArg[]): Promise<string | null> {
      calls.push(['client.xadd', args]);
      return '1700000100000-0';
    }
    pipeline(): RedisPipelineMock {
      const pipeArgs: XaddArg[][] = [];
      const pipe: RedisPipelineMock = {
        xadd: (...args: XaddArg[]) => {
          pipeArgs.push(args);
          return pipe;
        },
        exec: async () => {
          for (const args of pipeArgs) {
            calls.push(['client.xadd', args]);
          }
          return pipeArgs.map(() => [null, '1700000100000-0']);
        },
      };
      return pipe;
    }
    async quit(): Promise<string> {
      return 'OK';
    }
  }

  const Constructor: RedisClientConstructor = RecordingRedis;

  return {
    env: {
      Redis: {
        Client: Constructor,
      },
    },
    collected: () => calls,
  };
}

it.each(['json', 'flat'] as const)(
  'leaves a removed field out of the event it adds (%s)',
  async (serialization) => {
    const { env, collected } = spyEnv();
    const { elb } = await startFlow();
    elb('walker destination', {
      code: { ...destinationRedis, env },
      config: {
        settings: { redis: { streamKey: 'walkeros:events', serialization } },
        mapping: { product: { view: { remove: ['user.email'] } } },
      },
    });

    await elb(
      getEvent('product view', { user: { email: 'person@example.com' } }),
    );
    await new Promise((resolve) => setImmediate(resolve));

    const added = JSON.stringify(collected());
    expect(collected()).toHaveLength(1);
    expect(added).toContain('product view');
    expect(added).not.toContain('person@example.com');
  },
);

// Every example's out runs in the conformance test (the kit's item 1).
it('declares simulation paths that resolve', () =>
  expectSimulationResolves(examples.env));

// Event timestamps are epoch milliseconds: a seconds-sized value reads as 1970.
it('uses millisecond timestamps in every step example', () => {
  for (const example of Object.values(examples.step))
    if (isObject(example.in))
      expect(example.in.timestamp).toBeGreaterThan(1e12);
});
