// The @fullstory/browser package is ESM -- stub the import so Jest can load it.
jest.mock('@fullstory/browser', () => ({
  __esModule: true,
  init: jest.fn(),
  FullStory: jest.fn(),
  isInitialized: jest.fn(() => false),
}));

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
 * Install recording spies onto an Env's fullstory methods. Calls are
 * collected into a shared array and prefixed with the dotted method path
 * so the assertion can compare directly against the example `out` shape.
 */
function spyEnv(env: Env): {
  env: Env;
  collected: () => CallRecord[];
} {
  const calls: CallRecord[] = [];
  const makeSpy =
    (name: string) =>
    (...args: unknown[]) => {
      calls.push([`fullstory.${name}`, ...args]);
    };
  env.fullstory = {
    init: makeSpy('init') as NonNullable<Env['fullstory']>['init'],
    trackEvent: makeSpy('trackEvent') as NonNullable<
      Env['fullstory']
    >['trackEvent'],
    setIdentity: makeSpy('setIdentity') as NonNullable<
      Env['fullstory']
    >['setIdentity'],
    setProperties: makeSpy('setProperties') as NonNullable<
      Env['fullstory']
    >['setProperties'],
    shutdown: makeSpy('shutdown'),
    start: makeSpy('start'),
  };
  return { env, collected: () => calls };
}

describe('fullstory destination -- step examples', () => {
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
      const baseSettings: Partial<Settings> = { orgId: 'o-TEST-na1' };

      if (example.command === 'consent') {
        const { settings, config } = applyExample(example, baseSettings);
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

      // Drop the init-time call -- every example triggers init once.
      const expected = (example.out ?? []) as ReadonlyArray<CallRecord>;
      const actual = collected()
        .slice(before)
        .filter(([path]) => path !== 'fullstory.init');

      expect(actual).toEqual(expected);
    },
  );
});

it('declares simulation paths that resolve', () =>
  expectSimulationResolves(examples.env));

describe('example text', () => {
  // @fullstory/browser injects fs.js without awaiting it: a script load error
  // never throws into init, so only a throwing start is reported.
  it('reports a throwing start, not a blocked script', () => {
    const { description } = examples.step.fullstoryUnreachable;
    expect(description).not.toContain('network error');
    expect(description).toContain(
      'A blocked or unreachable fs.js script throws nothing',
    );
  });
});
