// The @hotjar/browser package is ESM -- stub the import so Jest can load it.
jest.mock('@hotjar/browser', () => ({
  __esModule: true,
  default: {},
}));

import type { WalkerOS, Mapping as WalkerOSMapping } from '@walkeros/core';
import { startFlow } from '@walkeros/collector';
import type { Logger } from '@walkeros/core';
import { clone, createEvent, Level } from '@walkeros/core';
import { destinationHotjar } from '..';
import { examples } from '../dev';
import type { Env, Settings } from '../types';
import { applyExample, expectSimulationResolves } from '@walkeros/core/dev';

type CallRecord = [string, ...unknown[]];

/**
 * Install spies onto an Env's hotjar methods. Calls are collected into
 * a shared array and prefixed with the dotted method path.
 */
function spyEnv(env: Env): {
  env: Env;
  collected: () => CallRecord[];
} {
  const calls: CallRecord[] = [];
  const makeSpy =
    (name: string) =>
    (...args: unknown[]) => {
      calls.push([`hotjar.${name}`, ...args]);
      return true;
    };
  env.hotjar = {
    init: makeSpy('init') as NonNullable<Env['hotjar']>['init'],
    event: makeSpy('event'),
    identify: makeSpy('identify') as NonNullable<Env['hotjar']>['identify'],
    stateChange: makeSpy('stateChange'),
    isReady: () => true,
  };
  return { env, collected: () => calls };
}

describe('hotjar destination -- step examples', () => {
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

  it.each(Object.entries(examples.step))('%s', async (name, rawExample) => {
    const example = rawExample as {
      in?: unknown;
      mapping?: unknown;
      out?: ReadonlyArray<CallRecord>;
      command?: 'consent' | 'user' | 'config' | 'run';
    };

    const env = clone(examples.env.push) as Env;
    const { env: spiedEnv, collected } = spyEnv(env);

    const dest = jest.requireActual('../').default;
    const { elb } = await startFlow();

    const baseSettings: Partial<Settings> & { siteId: number } = {
      siteId: 1234567,
    };

    // Standard event example (no command examples -- Hotjar has no consent handler).
    const event = example.in as WalkerOS.Event;
    const mapping = example.mapping as WalkerOSMapping.Rule | undefined;
    const mappingConfig = mapping
      ? { [event.entity]: { [event.action]: mapping } }
      : undefined;

    const { settings, config } = applyExample(rawExample, baseSettings, {
      mapping: mappingConfig,
    });

    elb('walker destination', {
      code: { ...dest, env: spiedEnv },
      config: { ...config, settings },
    });
    await elb(event);

    // Drop the init call -- every example triggers init once, it is not part
    // of the declared `out`.
    const expected = (example.out ?? []) as ReadonlyArray<CallRecord>;
    const actual = collected().filter(([path]) => path !== 'hotjar.init');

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
        hotjar: {
          code: {
            ...destinationHotjar,
            env: spyEnv(clone(examples.env.push)).env,
          },
          config: {
            settings: { siteId: 1234567 },
            mapping: {
              company: {
                update: {
                  silent: true,
                  settings: { stateChange: 'data.none' },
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
        'Hotjar skipped stateChange: stateChange resolved to nothing',
        expect.objectContaining({ event: 'company update' }),
      ],
    ]);
  });
});

it('declares simulation paths that resolve', () =>
  expectSimulationResolves(examples.env));
