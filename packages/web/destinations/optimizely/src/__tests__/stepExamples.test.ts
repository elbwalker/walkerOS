jest.mock('@optimizely/optimizely-sdk', () => ({
  __esModule: true,
}));

import type { WalkerOS, Mapping as WalkerOSMapping } from '@walkeros/core';
import { startFlow } from '@walkeros/collector';
import { isObject } from '@walkeros/core';
import { examples } from '../dev';
import type { Env, OptimizelyUserContext, Settings } from '../types';
import { applyExample, expectSimulationResolves } from '@walkeros/core/dev';

type CallRecord = [string, ...unknown[]];

/**
 * Builds a recording Env where SDK methods append to a shared call log.
 */
function spyEnv(): { env: Env; collected: () => CallRecord[] } {
  const calls: CallRecord[] = [];

  const mockUserContext: OptimizelyUserContext = {
    trackEvent: (eventKey: string, eventTags?: Record<string, unknown>) => {
      calls.push(['optimizely.trackEvent', eventKey, eventTags ?? {}]);
    },
    setAttribute: (key: string, value: unknown) => {
      calls.push(['optimizely.setAttribute', key, value]);
    },
  };

  const env: Env = {
    optimizely: {
      createInstance: () => ({
        onReady: () => Promise.resolve({ success: true }),
        createUserContext: () => mockUserContext,
        close: () => {
          calls.push(['optimizely.close']);
        },
      }),
      createPollingProjectConfigManager: () => ({}),
      createBatchEventProcessor: () => ({}),
    },
  };

  return { env, collected: () => calls };
}

describe('optimizely destination -- step examples', () => {
  // StepExample renders the description, in, mapping and out, not the
  // settings an example merges in or the config.consent the runner sets for
  // a consent command, so a public example names them.
  it('public examples name the settings and consent they run with', () => {
    const unnamed = Object.entries(examples.step).flatMap(([name, example]) =>
      example.public === false
        ? []
        : [
            ...Object.keys(example.settings ?? {}).map(
              (key) => `settings.${key}`,
            ),
            ...(example.command === 'consent' ? ['config.consent'] : []),
          ]
            .filter((term) => !example.description?.includes(term))
            .map((term) => `${name}: ${term}`),
    );
    expect(unnamed).toEqual([]);
  });

  // Non-public examples (silent, failures) run in the conformance test.
  it.each(
    Object.entries(examples.step).filter(
      ([, example]) => example.public !== false,
    ),
  )('%s', async (name, example) => {
    const { env, collected } = spyEnv();
    const dest = jest.requireActual('../').default;
    const { elb } = await startFlow();

    const baseSettings: Partial<Settings> = {
      sdkKey: 'test-sdk-key',
      userId: 'user.id',
    };

    if (example.command === 'consent') {
      const { settings, config } = applyExample(example, baseSettings, {
        consent: { analytics: true },
      });
      await elb('walker destination', {
        code: { ...dest, env },
        config: { ...config, settings },
      });
      // A revoke acts on a granted destination: its revoked keys are granted
      // first.
      const input = isObject(example.in) ? example.in : {};
      const grant = Object.fromEntries(
        Object.entries(input)
          .filter(([, value]) => value === false)
          .map(([key]) => [key, true]),
      );
      if (Object.keys(grant).length) await elb('walker consent', grant);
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
        code: { ...dest, env },
        config: { ...config, settings },
      });
      await elb(event);
    }

    const expected = (example.out ?? []) as ReadonlyArray<CallRecord>;
    const actual = collected();

    expect(actual).toEqual(expected);
  });
});

it('declares simulation paths that resolve', () =>
  expectSimulationResolves(examples.env));
