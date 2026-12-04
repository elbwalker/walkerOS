import type { WalkerOS, Mapping as WalkerOSMapping } from '@walkeros/core';
import { startFlow } from '@walkeros/collector';
import { clone, isObject } from '@walkeros/core';
import { examples } from '../dev';
import type { Env, HeapSDK, Settings } from '../types';
import { applyExample, expectSimulationResolves } from '@walkeros/core/dev';

type CallRecord = [string, ...unknown[]];

/**
 * Install spies onto an Env's window.heap methods. Calls are collected
 * into a shared array as ['methodName', ...args].
 */
function spyEnv(env: Env): { env: Env; collected: () => CallRecord[] } {
  const calls: CallRecord[] = [];
  const record =
    (name: string) =>
    (...args: unknown[]) => {
      calls.push([`window.heap.${name}`, ...args]);
    };

  const heap: HeapSDK = {
    load: record('load') as HeapSDK['load'],
    track: record('track') as HeapSDK['track'],
    identify: record('identify') as HeapSDK['identify'],
    resetIdentity: record('resetIdentity'),
    addUserProperties: record(
      'addUserProperties',
    ) as HeapSDK['addUserProperties'],
    addEventProperties: record(
      'addEventProperties',
    ) as HeapSDK['addEventProperties'],
    clearEventProperties: record('clearEventProperties'),
    startTracking: record('startTracking'),
    stopTracking: record('stopTracking'),
    appid: 'test-app-id',
  };

  env.window = { heap };
  return { env, collected: () => calls };
}

describe('heap destination — step examples', () => {
  // Non-public examples (silent) run in the conformance test.
  const published = Object.entries(examples.step).filter(
    ([, example]) => example.public !== false,
  );

  it.each(published)('%s', async (name, example) => {
    const env = clone(examples.env.push) as Env;
    const { env: spiedEnv, collected } = spyEnv(env);

    const dest = jest.requireActual('../').default;
    const { elb } = await startFlow();

    // Effects before this index belong to a revoke's prior grant.
    let before = 0;
    const baseSettings: Partial<Settings> = { appId: 'test-app-id' };

    if (example.command === 'consent') {
      // Consent examples: declare the consent key on the destination so
      // on() knows what to check, then fire walker consent.
      const { settings, config } = applyExample(example, baseSettings, {
        consent: { analytics: true },
      });
      await elb('walker destination', {
        code: { ...dest, env: spiedEnv },
        config: { ...config, settings },
      });
      // A revoke acts on a granted destination: its revoked keys are granted
      // first, and only the revoke's own calls are asserted.
      const input = isObject(example.in) ? example.in : {};
      const grant = Object.fromEntries(
        Object.entries(input)
          .filter(([, value]) => value === false)
          .map(([key]) => [key, true]),
      );
      if (Object.keys(grant).length) await elb('walker consent', grant);
      before = collected().length;
      await elb('walker consent', example.in as WalkerOS.Consent);
    } else {
      const event = example.in as WalkerOS.Event;
      const mapping = example.mapping as WalkerOSMapping.Rule | undefined;
      const mappingConfig = mapping
        ? { [event.entity]: { [event.action]: mapping } }
        : undefined;

      const { settings, config } = applyExample(example, baseSettings, {
        mapping: mappingConfig,
      });
      await elb('walker destination', {
        code: { ...dest, env: spiedEnv },
        config: { ...config, settings },
      });
      await elb(event);
    }

    const expected = (example.out ?? []) as ReadonlyArray<CallRecord>;
    // Filter init-time load() call.
    const actual = collected()
      .slice(before)
      .filter(([path]) => path !== 'window.heap.load');
    expect(actual).toEqual(expected);
  });
});

it('declares simulation paths that resolve', () =>
  expectSimulationResolves(examples.env));
