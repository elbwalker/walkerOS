import type {
  Flow,
  WalkerOS,
  Mapping as WalkerOSMapping,
} from '@walkeros/core';
import { startFlow } from '@walkeros/collector';
import type { Logger } from '@walkeros/core';
import { clone, createEvent, isObject, Level } from '@walkeros/core';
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
      identify: (...args) => calls.push(['ttq.instance.identify', ...args]),
    };
  };
  ttq.enableCookie = record('enableCookie');
  ttq.disableCookie = record('disableCookie');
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
