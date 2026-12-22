// posthog-js is ESM-first and Jest's CJS transformer can't parse it at
// import time. Tests always wire their own mock via env.posthog, so the
// real module is never touched — we stub the import with an empty
// namespace to satisfy Jest's loader. This mirrors the clarity test.
jest.mock('posthog-js', () => ({
  __esModule: true,
  default: {},
}));

import type {
  Flow,
  WalkerOS,
  Mapping as WalkerOSMapping,
} from '@walkeros/core';
import { startFlow } from '@walkeros/collector';
import type { Logger } from '@walkeros/core';
import { clone, createEvent, isObject, Level } from '@walkeros/core';
import { destinationPostHog } from '..';
import { examples } from '../dev';
import type { Env, PostHogSDK, Settings } from '../types';
import { applyExample, expectSimulationResolves } from '@walkeros/core/dev';
import { mockScriptDocument } from '@walkeros/web-core/dev';

type CallRecord = [string, ...unknown[]];

function spyEnv(env: Env): { env: Env; collected: () => CallRecord[] } {
  const calls: CallRecord[] = [];
  // Opt-in state answers the last opt call.
  let optedIn = false;
  const sdk: PostHogSDK = {
    init: ((token: string, config?: unknown) => {
      calls.push(['posthog.init', token, config]);
      return sdk;
    }) as PostHogSDK['init'],
    capture: (eventName, properties, options) => {
      calls.push(['posthog.capture', eventName, properties ?? {}, options]);
      return { event: eventName };
    },
    identify: ((
      distinctId?: string,
      userPropertiesToSet?: Record<string, unknown>,
      userPropertiesToSetOnce?: Record<string, unknown>,
    ) => {
      const args: unknown[] = [distinctId];
      if (userPropertiesToSet !== undefined) args.push(userPropertiesToSet);
      if (userPropertiesToSetOnce !== undefined)
        args.push(userPropertiesToSetOnce);
      calls.push(['posthog.identify', ...args]);
    }) as PostHogSDK['identify'],
    setPersonProperties: ((
      userPropertiesToSet?: Record<string, unknown>,
      userPropertiesToSetOnce?: Record<string, unknown>,
    ) => {
      calls.push([
        'posthog.setPersonProperties',
        userPropertiesToSet,
        userPropertiesToSetOnce,
      ]);
    }) as PostHogSDK['setPersonProperties'],
    group: ((
      groupType: string,
      groupKey: string,
      groupPropertiesToSet?: Record<string, unknown>,
    ) => {
      const args: unknown[] = [groupType, groupKey];
      if (groupPropertiesToSet !== undefined) args.push(groupPropertiesToSet);
      calls.push(['posthog.group', ...args]);
    }) as PostHogSDK['group'],
    reset: (() => {
      calls.push(['posthog.reset']);
    }) as PostHogSDK['reset'],
    has_opted_in_capturing: () => optedIn,
    get_explicit_consent_status: () => 'pending',
    opt_in_capturing: () => {
      optedIn = true;
      calls.push(['posthog.opt_in_capturing']);
    },
    opt_out_capturing: () => {
      optedIn = false;
      calls.push(['posthog.opt_out_capturing']);
    },
  };
  env.posthog = sdk;
  return { env, collected: () => calls };
}

describe('posthog destination — step examples', () => {
  it.each<[string, Flow.StepExample<Partial<Settings>>]>(
    Object.entries(examples.step),
  )('%s', async (name, example) => {
    const env = clone(examples.env.push) as Env;
    env.document = mockScriptDocument();
    const { env: spiedEnv, collected } = spyEnv(env);

    const dest = jest.requireActual('../').default;
    const { elb } = await startFlow();

    // Effects before this index belong to a revoke's prior grant.
    let before = 0;
    const baseSettings: Partial<Settings> = { apiKey: 'phc_test' };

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
      elb('walker destination', {
        code: { ...dest, env: spiedEnv },
        config: { ...config, settings },
      });
      await elb(event);
    }

    // Drop init — every example triggers init once; it's not part of `out`.
    const expected = (example.out ?? []) as ReadonlyArray<CallRecord>;
    const actual = collected()
      .slice(before)
      .filter(([path]) => path !== 'posthog.init');

    expect(actual).toEqual(expected);
  });

  it('writes one DEBUG line naming the event and the mapping key for a declared skip', async () => {
    const lines: Array<[Level, string, unknown]> = [];
    const handler: Logger.Handler = (level, message, context) => {
      lines.push([level, message, context]);
    };
    const { elb } = await startFlow({
      logger: { level: 'DEBUG', handler },
      destinations: {
        posthog: {
          code: {
            ...destinationPostHog,
            env: {
              ...clone(examples.env.push),
              document: mockScriptDocument(),
            },
          },
          config: {
            settings: { apiKey: 'k' },
            mapping: {
              company: {
                update: {
                  silent: true,
                  settings: {
                    group: {
                      map: { type: { value: 'company' }, key: 'data.none' },
                    },
                  },
                },
              },
            },
          },
        },
      },
    });

    expect((await elb(createEvent({ name: 'company update' }))).ok).toBe(true);
    expect(lines.filter(([, message]) => message.includes('skipped'))).toEqual([
      [
        Level.DEBUG,
        'PostHog skipped group: group resolved to nothing',
        expect.objectContaining({ event: 'company update' }),
      ],
    ]);
  });
});

it('declares simulation paths that resolve', () =>
  expectSimulationResolves(examples.env));
