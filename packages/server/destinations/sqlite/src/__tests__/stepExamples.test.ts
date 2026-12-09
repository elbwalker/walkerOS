import type { WalkerOS, Mapping as WalkerOSMapping } from '@walkeros/core';
import { isObject } from '@walkeros/core';
import { startFlow } from '@walkeros/collector';
import { examples } from '../dev';
import type {
  Env,
  Settings,
  SqliteClient,
  SqliteClientFactory,
} from '../types';
import { applyExample, expectSimulationResolves } from '@walkeros/core/dev';

type CallRecord = [string, ...unknown[]];
type ExpectedOut = CallRecord | CallRecord[];

function flatten(out: unknown): CallRecord[] {
  if (!Array.isArray(out) || out.length === 0) return [];
  if (typeof out[0] === 'string') return [out as CallRecord];
  return out as CallRecord[];
}

/**
 * Recording Env -- wraps a mock SqliteClient whose prepared inserts append
 * to a shared call log as ['client.runInsert', unknown[]].
 */
function spyEnv(): { env: Env; collected: () => CallRecord[] } {
  const calls: CallRecord[] = [];

  const client: SqliteClient = {
    async execute() {
      // CREATE TABLE calls are not recorded -- only inserts matter for assertions.
    },
    prepare() {
      return async (args) => {
        calls.push(['client.runInsert', args as unknown[]]);
      };
    },
    // Every table an example names exists, as after `walkeros setup`.
    async query(_sql, params) {
      return [{ name: params?.[0] }];
    },
    async close() {
      // no-op
    },
  };

  const factory: SqliteClientFactory = () => Promise.resolve(client);

  return {
    env: { SqliteDriver: factory },
    collected: () => calls,
  };
}

describe('sqlite server destination -- step examples', () => {
  it.each(Object.entries(examples.step))('%s', async (_name, rawExample) => {
    const example = rawExample as {
      in?: unknown;
      mapping?: unknown;
      out?: unknown;
    };

    const { env, collected } = spyEnv();
    const dest = jest.requireActual('../').default;
    const { elb } = await startFlow();

    const baseSettings: Settings = {
      sqlite: {
        url: ':memory:',
        // Legacy-compat: drive the auto-create path so init() does not require
        // pre-existing table state in step-example simulations.
        schema: 'auto',
      },
    };

    const event = example.in as WalkerOS.Event;
    const mapping = example.mapping as WalkerOSMapping.Rule | undefined;
    const mappingConfig = mapping
      ? { [event.entity]: { [event.action]: mapping } }
      : undefined;

    const { settings, config } = applyExample(rawExample, baseSettings, {
      mapping: mappingConfig,
    });

    elb('walker destination', {
      code: { ...dest, env },
      config: { ...config, settings },
    });

    await elb(event);

    // Let async push settle.
    await new Promise((resolve) => setImmediate(resolve));

    const expected = flatten(example.out as ExpectedOut);
    const actual = collected();
    expect(actual).toEqual(expected);
  });
});

it('declares simulation paths that resolve', () =>
  expectSimulationResolves(examples.env));

// Event timestamps are epoch milliseconds: a seconds-sized value reads as 1970.
it('uses millisecond timestamps in every step example', () => {
  for (const example of Object.values(examples.step))
    if (isObject(example.in))
      expect(example.in.timestamp).toBeGreaterThan(1e12);
});
