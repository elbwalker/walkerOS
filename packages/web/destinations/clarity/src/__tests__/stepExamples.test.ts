import type {
  Flow,
  WalkerOS,
  Mapping as WalkerOSMapping,
} from '@walkeros/core';
import { startFlow } from '@walkeros/collector';
import { clone, isObject } from '@walkeros/core';
import { examples } from '../dev';
import type { Env, Settings } from '../types';
import { applyExample, expectSimulationResolves } from '@walkeros/core/dev';

type CallRecord = [string, ...unknown[]];

/**
 * Install jest spies onto an Env's clarity methods. Calls are collected into
 * a shared array and prefixed with the dotted method path so the assertion
 * can compare directly against the example `out` shape.
 */
function spyEnv(env: Env): {
  env: Env;
  collected: () => CallRecord[];
} {
  const calls: CallRecord[] = [];
  const makeSpy =
    (name: string) =>
    (...args: unknown[]) => {
      calls.push([`clarity.${name}`, ...args]);
    };
  env.clarity = {
    init: makeSpy('init'),
    identify: makeSpy('identify') as NonNullable<Env['clarity']>['identify'],
    setTag: makeSpy('setTag') as NonNullable<Env['clarity']>['setTag'],
    event: makeSpy('event'),
    consentV2: makeSpy('consentV2') as NonNullable<Env['clarity']>['consentV2'],
    upgrade: makeSpy('upgrade'),
  };
  return { env, collected: () => calls };
}

describe('clarity destination -- step examples', () => {
  // StepExample renders the description, in, mapping and out, not the
  // settings an example merges in, so a public example names them.
  it('public examples name the settings they run with', () => {
    const unnamed = Object.entries(examples.step).flatMap(([name, example]) =>
      example.public === false
        ? []
        : Object.keys(example.settings ?? {})
            .filter((key) => !example.description?.includes(`settings.${key}`))
            .map((key) => `${name}: settings.${key}`),
    );
    expect(unnamed).toEqual([]);
  });

  // Non-public examples (silent, failures) run in the conformance test.
  const published = Object.entries(examples.step).filter(
    ([, example]) => example.public !== false,
  );

  it.each<[string, Flow.StepExample<Partial<Settings>>]>(published)(
    '%s',
    async (name, example) => {
      const env = clone(examples.env.push) as Env;
      const { env: spiedEnv, collected } = spyEnv(env);

      const dest = jest.requireActual('../').default;
      const { elb } = await startFlow();

      // Effects before this index belong to a revoke's prior grant.
      let before = 0;
      const baseSettings: Partial<Settings> = { apiKey: 'test-project' };

      if (example.command === 'consent') {
        // Command examples: route `in` through elb('walker <command>', in)
        // rather than pushing it as an event. Declare the required consent on
        // the destination so the collector gates init until consent is granted.
        const { settings, config } = applyExample(example, baseSettings, {
          consent: { analytics: true, marketing: true },
        });
        await elb('walker destination', {
          code: { ...dest, env: spiedEnv },
          config: { ...config, settings },
        });
        // A revoke acts on a granted destination: its revoked keys are
        // granted first, and only the revoke's own calls are asserted.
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
        // Standard event example.
        const event = example.in as WalkerOS.Event;
        const mapping = example.mapping as WalkerOSMapping.Rule | undefined;
        const mappingConfig = mapping
          ? { [event.entity]: { [event.action]: mapping } }
          : undefined;

        const { settings, config } = applyExample(example, baseSettings, {
          mapping: mappingConfig,
        });
        elb('walker destination', {
          code: { ...dest, env: spiedEnv },
          config: { ...config, settings },
        });
        await elb(event);
      }

      // Drop the init call: every example triggers init once, it is not part
      // of the declared `out`.
      const expected = (example.out ?? []) as ReadonlyArray<CallRecord>;
      const actual = collected()
        .slice(before)
        .filter(([path]) => path !== 'clarity.init');

      expect(actual).toEqual(expected);
    },
  );
});

it('declares simulation paths that resolve', () =>
  expectSimulationResolves(examples.env));
