import type {
  Destination,
  WalkerOS,
  Mapping as WalkerOSMapping,
} from '@walkeros/core';
import { startFlow } from '@walkeros/collector';
import { clone, createLogger } from '@walkeros/core';
import { examples } from '../dev';
import type { Env } from '../types';
import { applyExample, expectSimulationResolves } from '@walkeros/core/dev';

type CallRecord = [string, ...unknown[]];

const initOwn = applyExample(examples.step.init);
const initConfig = { ...initOwn.config, settings: initOwn.settings };
const initOut = (examples.step.init.out ?? []) as ReadonlyArray<CallRecord>;

const noopLogger = createLogger();

/**
 * Snowplow's queue API is `window.snowplow(method, ...args)`. We record
 * each call as `['snowplow.<method>', ...args]` — matching the dotted
 * SDK-namespace convention used by amplitude/tiktok step examples.
 */
function spySnowplow(env: Env): {
  env: Env;
  collected: () => CallRecord[];
} {
  const calls: CallRecord[] = [];
  env.window.snowplow = ((...args: unknown[]) => {
    const [method, ...rest] = args;
    if (typeof method !== 'string') return;
    calls.push([`snowplow.${method}`, ...rest]);
  }) as Env['window']['snowplow'];
  return { env, collected: () => calls };
}

describe('snowplow destination — step examples', () => {
  // The consent revoke runs in the conformance test (gated, granted first)
  // and in consent.test.ts.
  const stepEntries = Object.entries(examples.step).filter(
    ([name, example]) => name !== 'init' && example.command !== 'consent',
  );

  it('init', async () => {
    const env = clone(examples.env.push) as Env;
    const { env: spiedEnv, collected } = spySnowplow(env);

    const dest = jest.requireActual('../').default;

    await dest.init({
      id: 'snowplow',
      config: initConfig,
      env: spiedEnv,
      logger: noopLogger,
      collector: {} as Destination.Context['collector'],
    });

    expect(collected()).toEqual(initOut);
  });

  it.each(stepEntries)('%s', async (_name, rawExample) => {
    const example = rawExample as {
      in?: unknown;
      mapping?: unknown;
      out?: ReadonlyArray<CallRecord>;
      command?: 'consent' | 'user' | 'config' | 'run';
    };

    const env = clone(examples.env.push) as Env;
    const { env: spiedEnv, collected } = spySnowplow(env);

    const dest = jest.requireActual('../').default;
    const { elb } = await startFlow();

    if (example.command === 'consent') {
      await elb('walker destination', {
        code: { ...dest, env: spiedEnv },
        config: initConfig,
      });
      await elb('walker consent', example.in as WalkerOS.Consent);
    } else {
      const event = example.in as WalkerOS.Event;
      const mapping = example.mapping as WalkerOSMapping.Rule | undefined;
      const mappingConfig = mapping
        ? { [event.entity]: { [event.action]: mapping } }
        : undefined;

      await elb('walker destination', {
        code: { ...dest, env: spiedEnv },
        config: { ...initConfig, mapping: mappingConfig },
      });
      await elb(event);
    }

    const expected = (example.out ?? []) as ReadonlyArray<CallRecord>;
    const actual = collected().slice(initOut.length);

    expect(actual).toEqual(expected);
  });
});

it('declares simulation paths that resolve', () =>
  expectSimulationResolves(examples.env));
