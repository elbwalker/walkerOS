import type {
  Flow,
  WalkerOS,
  Mapping as WalkerOSMapping,
} from '@walkeros/core';
import { startFlow } from '@walkeros/collector';
import type { Logger } from '@walkeros/core';
import { clone, createEvent, getEvent, isObject, Level } from '@walkeros/core';
import { applyExample } from '@walkeros/core/dev';
import { destinationTikTok } from '..';
import { examples } from '../dev';
import type { Env, Settings, TTQ } from '../types';

type CallRecord = [string, ...unknown[]];

/**
 * Wrap every method on the mock ttq with a spy that records
 * ['ttq.<method>', ...args] into a shared collector array.
 */
function spyTtq(env: Env): {
  env: Env;
  collected: () => CallRecord[];
  reset: () => void;
} {
  const calls: CallRecord[] = [];
  const ttq = env.window.ttq;
  const record =
    (method: keyof TTQ) =>
    (...args: unknown[]): void => {
      calls.push([`ttq.${String(method)}`, ...args]);
    };
  ttq.load = record('load');
  ttq.page = record('page');
  ttq.instance = (pixelId) => {
    calls.push(['ttq.instance', pixelId]);
    return {
      track: (...args) => calls.push(['ttq.instance.track', ...args]),
      page: (...args) => calls.push(['ttq.instance.page', ...args]),
      identify: (...args) => calls.push(['ttq.instance.identify', ...args]),
    };
  };
  ttq.holdConsent = record('holdConsent');
  ttq.revokeConsent = record('revokeConsent');
  ttq.grantConsent = record('grantConsent');
  return { env, collected: () => calls, reset: () => (calls.length = 0) };
}

describe('tiktok destination: step examples', () => {
  // StepExample renders the description, in, mapping and out, not the
  // settings and config an example merges in, so a public example names them.
  it('public examples name the settings and config they run with', () => {
    const unnamed = Object.entries(examples.step).flatMap(([name, example]) =>
      example.public === false
        ? []
        : [
            ...Object.keys(example.settings ?? {}).map(
              (key) => `settings.${key}`,
            ),
            ...Object.keys(isObject(example.config) ? example.config : {}).map(
              (key) => `config.${key}`,
            ),
          ]
            .filter((term) => !example.description?.includes(term))
            .map((term) => `${name}: ${term}`),
    );
    expect(unnamed).toEqual([]);
  });

  it.each<[string, Flow.StepExample<Partial<Settings>>]>(
    Object.entries(examples.step),
  )('%s', async (name, example) => {
    // Fresh clone per test so mutations don't bleed across cases.
    const env = clone(examples.env.push);
    const { env: spiedEnv, collected, reset } = spyTtq(env);

    const dest = jest.requireActual('../').default;
    const { elb } = await startFlow();

    const baseSettings: Partial<Settings> = {
      apiKey: 'C4A1B2C3D4E5F6A7B8C9',
    };

    if (example.command === 'consent') {
      const { settings, config } = applyExample(example, baseSettings);
      await elb('walker destination', {
        code: { ...dest, env: spiedEnv },
        config: { ...config, settings },
      });
      // A revoke acts on a granted destination: its revoked keys are
      // granted first, and the example's out is what the revoke calls.
      const input = isObject(example.in) ? example.in : {};
      const grant = Object.fromEntries(
        Object.entries(input)
          .filter(([, value]) => value === false)
          .map(([key]) => [key, true]),
      );
      if (Object.keys(grant).length) {
        await elb('walker consent', grant);
        reset();
      }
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

    // Drop ttq.load: it's an init-time call, not part of per-push `out`.
    // Examples name the vendor call by its simulation path (window.ttq.*).
    const expected = ((example.out ?? []) as ReadonlyArray<CallRecord>).map(
      ([path, ...args]): CallRecord => [path.replace(/^window\./, ''), ...args],
    );
    const actual = collected().filter(([path]) => path !== 'ttq.load');

    expect(actual).toEqual(expected);
  });

  it.each<[Partial<Settings>, Record<string, unknown>]>([
    [{}, { historyObserver: false }],
    [
      { historyObserver: true, limited_data_use: true },
      { historyObserver: true, limited_data_use: true },
    ],
  ])('loads the pixel with %j as %j', async (settings, options) => {
    const { env, collected } = spyTtq(clone(examples.env.push));
    const { elb } = await startFlow({
      destinations: {
        tiktok: {
          code: { ...destinationTikTok, env },
          config: { settings: { apiKey: 'k', ...settings } },
        },
      },
    });

    await elb(getEvent('product view'));

    expect(collected().filter(([path]) => path === 'ttq.load')).toEqual([
      ['ttq.load', 'k', options],
    ]);
  });

  it('warns once that auto_config is no load option and loads without it', async () => {
    const lines: unknown[] = [];
    const handler: Logger.Handler = (level, message) => {
      if (level === Level.WARN) lines.push(message);
    };
    const { env, collected } = spyTtq(clone(examples.env.push));
    const { elb } = await startFlow({
      logger: { level: 'WARN', handler },
      destinations: {
        tiktok: {
          code: { ...destinationTikTok, env },
          config: { settings: { apiKey: 'k', auto_config: false } },
        },
      },
    });

    await elb(getEvent('product view'));
    await elb(getEvent('product view'));

    expect(lines).toEqual([
      expect.stringContaining(
        'TikTok has no auto_config load option: Automatic Advanced Matching is switched in Events Manager',
      ),
    ]);
    expect(collected().filter(([path]) => path === 'ttq.load')).toEqual([
      ['ttq.load', 'k', { historyObserver: false }],
    ]);
  });

  it.each<[string, WalkerOS.Event, Partial<Settings>]>([
    ['track', getEvent('product view'), {}],
    ['page', getEvent('page view'), {}],
    [
      'identify',
      getEvent('product view'),
      { identify: { map: { external_id: 'user.id' } } },
    ],
  ])(
    'fails the push without a retry when the Pixel %s throws',
    async (method, event, settings) => {
      const env = clone(examples.env.push);
      const pixel = { track: () => {}, page: () => {}, identify: () => {} };
      env.window.ttq.instance = () => ({
        ...pixel,
        [method]: () => {
          throw new Error('Pixel failed');
        },
      });
      const { elb } = await startFlow({
        destinations: {
          tiktok: {
            code: { ...destinationTikTok, env },
            config: { settings: { apiKey: 'k', ...settings } },
          },
        },
      });

      const result = await elb(event);

      expect(result.failed?.tiktok?.reason).toMatchObject({
        code: 'transport',
        retryable: false,
      });
    },
  );

  it('writes one DEBUG line naming the event and the mapping key for a declared skip', async () => {
    const lines: Array<[Level, string, unknown]> = [];
    const handler: Logger.Handler = (level, message, context) => {
      lines.push([level, message, context]);
    };
    const { elb } = await startFlow({
      logger: { level: 'DEBUG', handler },
      destinations: {
        tiktok: {
          code: {
            ...destinationTikTok,
            env: spyTtq(clone(examples.env.push)).env,
          },
          config: {
            settings: { apiKey: 'test-pixel-id' },
            mapping: {
              company: {
                update: {
                  silent: true,
                  settings: { identify: { map: { email: 'data.none' } } },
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
        'TikTok skipped identify: identify resolved to nothing',
        expect.objectContaining({ event: 'company update' }),
      ],
    ]);
  });
});
