import { startFlow } from '@walkeros/collector';
import type { Destination, Logger, WalkerOS } from '@walkeros/core';
import { clone, createEvent, getEvent, Level, StepError } from '@walkeros/core';
import { mockScriptDocument } from '@walkeros/web-core/dev';
import { destinationAmplitude } from '..';
import { examples } from '../dev';
import type { Rules, Settings } from '../types';

async function initCalls(settings: Settings): Promise<string[]> {
  const calls: string[] = [];
  const env = { ...clone(examples.env.push), document: mockScriptDocument() };
  const amplitude = env.amplitude;
  if (!amplitude) throw new Error('env.amplitude missing');
  amplitude.init = () => {
    calls.push('init');
    return { promise: Promise.resolve() };
  };
  amplitude.add = (plugin) => {
    calls.push(`add ${plugin.name}`);
    return { promise: Promise.resolve() };
  };
  const { elb } = await startFlow({
    destinations: {
      amplitude: { code: destinationAmplitude, config: { settings, env } },
    },
  });
  await elb(getEvent('page view'));
  return calls;
}

describe('amplitude destination', () => {
  it('starts analytics alone when no plugin is enabled', async () => {
    expect(await initCalls({ apiKey: 'key' })).toEqual(['init']);
  });

  it.each<[Partial<Settings>, string]>([
    [
      { sessionReplay: { sampleRate: 1 } },
      '@amplitude/plugin-session-replay-browser',
    ],
    [
      { experiment: { deploymentKey: 'deployment' } },
      '@amplitude/experiment-analytics-plugin',
    ],
    [{ engagement: true }, '@amplitude/engagement-browser'],
  ])(
    'starts analytics and only the plugin %j enables',
    async (plugin, name) => {
      expect(await initCalls({ apiKey: 'key', ...plugin })).toEqual([
        'init',
        `add ${name}`,
      ]);
    },
  );

  it('quick start sets the device', async () => {
    const calls: unknown[][] = [];
    const env = { ...clone(examples.env.push), document: mockScriptDocument() };
    if (!env.amplitude) throw new Error('env.amplitude missing');
    env.amplitude.setDeviceId = (device) => {
      calls.push(['setDeviceId', device]);
    };
    env.amplitude.track = (eventType) => {
      calls.push(['track', eventType]);
    };
    // As published: the minimal example's config is not typed for this package.
    const destinations: Destination.InitDestinations = {
      quickstart: {
        code: destinationAmplitude,
        config: {
          ...examples.minimal.config,
          settings: examples.minimal.settings,
          env,
        },
      },
    };
    const { elb } = await startFlow({ destinations });

    await elb(getEvent('page view', { consent: { analytics: true } }));

    expect(calls).toEqual([
      ['setDeviceId', 'c00k13'],
      ['track', 'page view'],
    ]);
  });

  it('writes one DEBUG line naming the event and the mapping key for a declared skip', async () => {
    const lines: Array<[Level, string, unknown]> = [];
    const handler: Logger.Handler = (level, message, context) => {
      lines.push([level, message, context]);
    };
    const { elb } = await startFlow({
      logger: { level: 'DEBUG', handler },
      destinations: {
        amplitude: {
          code: destinationAmplitude,
          config: {
            settings: { apiKey: 'key' },
            env: {
              ...clone(examples.env.push),
              document: mockScriptDocument(),
            },
            mapping: {
              company: {
                update: {
                  silent: true,
                  settings: {
                    group: {
                      map: { type: { value: 'company' }, name: 'data.none' },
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
        'Amplitude skipped setGroup: group resolved to nothing',
        expect.objectContaining({ event: 'company update' }),
      ],
    ]);
  });

  describe('instance names on one page', () => {
    /** Destinations amp0, amp1, ... on one page: their init instanceName and sends. */
    async function onOnePage(...setups: Settings[]) {
      const page = mockScriptDocument();
      const names: Array<[string, unknown]> = [];
      const tracked: string[] = [];
      const envOf = (id: string) => {
        const env = { ...clone(examples.env.push), document: page };
        if (env.amplitude) {
          env.amplitude.init = (_apiKey, options) => {
            names.push([id, options?.instanceName]);
            return { promise: Promise.resolve() };
          };
          env.amplitude.track = () => {
            tracked.push(id);
          };
        }
        return env;
      };
      const { elb } = await startFlow({
        destinations: Object.fromEntries(
          setups.map((settings, i) => [
            `amp${i}`,
            {
              code: destinationAmplitude,
              config: { settings, env: envOf(`amp${i}`) },
            },
          ]),
        ),
      });
      return { result: await elb(getEvent('page view')), names, tracked };
    }

    it.each<[string, Settings, unknown]>([
      [
        'without instanceName on the default instance',
        { apiKey: 'first' },
        undefined,
      ],
      [
        'with instanceName on that one',
        { apiKey: 'first', instanceName: 'project2' },
        'project2',
      ],
    ])('a destination %s', async (_, settings, name) => {
      const { names } = await onOnePage(settings);

      expect(names).toEqual([['amp0', name]]);
    });

    it.each<[string, Settings, Settings, string | undefined]>([
      [
        'without instanceName and another apiKey fails with config',
        { apiKey: 'first' },
        { apiKey: 'second' },
        'amplitude:$default_instance already runs on this page for first, not second',
      ],
      [
        'without instanceName and the same apiKey sends too',
        { apiKey: 'first' },
        { apiKey: 'first' },
        undefined,
      ],
      [
        'on the same instanceName with another apiKey fails with config',
        { apiKey: 'first', instanceName: 'project2' },
        { apiKey: 'second', instanceName: 'project2' },
        'amplitude:project2 already runs on this page for first, not second',
      ],
      [
        'on another instanceName sends too',
        { apiKey: 'first', instanceName: 'project1' },
        { apiKey: 'second', instanceName: 'project2' },
        undefined,
      ],
    ])('a second destination %s', async (_, first, second, message) => {
      const { result, tracked } = await onOnePage(first, second);

      expect(result.failed?.amp1?.reason).toEqual(
        message && expect.objectContaining({ code: 'config', message }),
      );
      expect(tracked).toEqual(message ? ['amp0'] : ['amp0', 'amp1']);
    });
  });

  describe('Session Replay on one page', () => {
    const first: Settings = {
      apiKey: 'first',
      sessionReplay: { sampleRate: 1 },
    };

    it.each<[string, Settings, string | undefined]>([
      [
        'replay for another project',
        {
          apiKey: 'second',
          instanceName: 'second',
          sessionReplay: { sampleRate: 1 },
        },
        'config',
      ],
      [
        'other replay options',
        { apiKey: 'first', sessionReplay: { sampleRate: 0.5 } },
        'config',
      ],
      ['the same replay setup', first, undefined],
      ['no replay', { apiKey: 'second', instanceName: 'second' }, undefined],
    ])('a second destination with %s', async (_, second, code) => {
      const page = mockScriptDocument();
      const tracked: string[] = [];
      const envOf = (name: string) => {
        const env = { ...clone(examples.env.push), document: page };
        if (env.amplitude)
          env.amplitude.track = () => {
            tracked.push(name);
          };
        return env;
      };
      const { elb } = await startFlow({
        destinations: {
          first: {
            code: destinationAmplitude,
            config: { settings: first, env: envOf('first') },
          },
          second: {
            code: destinationAmplitude,
            config: { settings: second, env: envOf('second') },
          },
        },
      });

      const result = await elb(getEvent('page view'));

      const error = result.failed?.second?.error;
      expect(error instanceof StepError ? error.code : undefined).toBe(code);
      expect(tracked).toEqual(code ? ['first'] : ['first', 'second']);
    });
  });
});

describe('amplitude destination rule data', () => {
  it('reports a rule data that is not an object once and sends the event without it', async () => {
    const run = async (rule: object) => {
      const calls: unknown[][] = [];
      const lines: Array<[Level, string, unknown]> = [];
      const handler: Logger.Handler = (level, message, context) => {
        lines.push([level, message, context]);
      };
      const env = {
        ...clone(examples.env.push),
        document: mockScriptDocument(),
      };
      if (!env.amplitude) throw new Error('env.amplitude missing');
      env.amplitude.track = (...args: unknown[]) => {
        calls.push(args);
        return { promise: Promise.resolve() };
      };
      const { elb } = await startFlow({
        logger: { handler },
        destinations: {
          amplitude: {
            code: { ...destinationAmplitude, env },
            config: {
              settings: { apiKey: 'key' },
              mapping: { product: { view: rule } },
            },
          },
        },
      });
      await elb(getEvent('product view'));
      return {
        calls,
        errors: lines.filter(([level]) => level === Level.ERROR),
      };
    };

    const plain = await run({});
    const bad = await run({ data: 'data.id' });

    expect(bad.calls).toEqual(plain.calls);
    expect(bad.calls).toHaveLength(1);
    expect(plain.errors).toEqual([]);
    expect(bad.errors).toHaveLength(1);
    expect(bad.errors[0][1]).toBe(
      'Mapped data is not an object and is not sent',
    );
    expect(bad.errors[0][2]).toMatchObject({ code: 'not-sent' });
  });
});

describe('amplitude identity', () => {
  const granted = getEvent('page view', { consent: { marketing: true } });
  const withdrawn = getEvent('page view', { consent: {} });
  const login = getEvent('user login', { consent: { marketing: true } });
  const logout = createEvent({ name: 'user logout', user: {} });
  const user = { key: 'user.id', consent: { marketing: true } };
  const device = 'user.device';

  it.each<
    [string, Partial<Settings>, Rules, WalkerOS.Event[], Array<string[]>]
  >([
    [
      'releases a user settings.identify set, once, when it stops resolving',
      { identify: { map: { user } } },
      {},
      [granted, withdrawn, withdrawn, granted],
      [
        ['setUserId', 'us3r'],
        ['track', 'page view'],
        ['reset'],
        ['track', 'page view'],
        ['track', 'page view'],
        ['setUserId', 'us3r'],
        ['track', 'page view'],
      ],
    ],
    [
      'sets a mapped device again after the release',
      { identify: { map: { user, device } } },
      {},
      [granted, withdrawn, withdrawn],
      [
        ['setUserId', 'us3r'],
        ['setDeviceId', 'c00k13'],
        ['track', 'page view'],
        ['reset'],
        ['setDeviceId', 'c00k13'],
        ['track', 'page view'],
        ['track', 'page view'],
      ],
    ],
    [
      'releases nothing when no user was set',
      { identify: { map: { user } } },
      {},
      [withdrawn],
      [['track', 'page view']],
    ],
    [
      'keeps the user of a login rule on events without that rule',
      { identify: { map: { device } } },
      { user: { login: { settings: { identify: { map: { user } } } } } },
      [login, withdrawn],
      [
        ['setUserId', 'us3r'],
        ['track', 'user login'],
        ['setDeviceId', 'c00k13'],
        ['track', 'page view'],
      ],
    ],
    [
      'releases once on an event with a reset rule',
      { identify: { map: { user } } },
      { user: { logout: { silent: true, settings: { reset: true } } } },
      [granted, logout, withdrawn],
      [
        ['setUserId', 'us3r'],
        ['track', 'page view'],
        ['reset'],
        ['track', 'page view'],
      ],
    ],
    [
      'sends numbers as text',
      { identify: { map: { user: { value: 12345 }, device: { value: 678 } } } },
      {},
      [granted],
      [
        ['setUserId', '12345'],
        ['setDeviceId', '678'],
        ['track', 'page view'],
      ],
    ],
  ])('%s', async (_, settings, mapping, events, expected) => {
    const calls: unknown[][] = [];
    const env = { ...clone(examples.env.push), document: mockScriptDocument() };
    if (!env.amplitude) throw new Error('env.amplitude missing');
    env.amplitude.setUserId = (id) => calls.push(['setUserId', id]);
    env.amplitude.setDeviceId = (id) => calls.push(['setDeviceId', id]);
    env.amplitude.reset = () => calls.push(['reset']);
    env.amplitude.track = (name) => calls.push(['track', name]);
    const { elb } = await startFlow({
      destinations: {
        amplitude: {
          code: { ...destinationAmplitude, env },
          config: { settings: { apiKey: 'key', ...settings }, mapping },
        },
      },
    });

    for (const event of events) await elb(event);

    expect(calls).toEqual(expected);
  });
});
