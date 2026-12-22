import type { Logger, WalkerOS } from '@walkeros/core';
import { getEvent, Level } from '@walkeros/core';
import { startFlow } from '@walkeros/collector';
import { examples } from '../dev';
import { destinationD8a, resetConsentState } from '..';
import type { Env, Settings } from '../types';

type Call = [string, ...unknown[]];

const SETTINGS: Settings = {
  property_id: 'property-1',
  server_container_url: 'https://global.t.d8a.tech/property-1/d/c',
};

const FOUR_DENIED = {
  ad_storage: 'denied',
  ad_user_data: 'denied',
  ad_personalization: 'denied',
  analytics_storage: 'denied',
};

const installStub = examples.env.init.installD8a;

/** A window whose d8a globals record `[globalName, ...args]`. */
function recordingEnv(
  calls: Call[],
  onCall: (args: unknown[]) => void = () => {},
): Env {
  const window: Env['window'] = {};
  return {
    window,
    installD8a: (opts) => {
      const name = opts?.globalName || 'd8a';
      window[name] =
        window[name] ||
        Object.assign(
          (...args: unknown[]) => {
            calls.push([name, ...args]);
            onCall(args);
          },
          {
            js: jest.fn(),
            config: jest.fn(),
            event: jest.fn(),
            set: jest.fn(),
            consent: jest.fn(),
          },
        );
      if (!installStub) throw new Error('examples env has no installD8a');
      return installStub(opts);
    },
  };
}

function lineLogger() {
  const lines: Array<[Level, string, Logger.LogContext]> = [];
  const handler: Logger.Handler = (level, message, context) => {
    lines.push([level, message, context]);
  };
  return {
    logger: { level: 'DEBUG' as const, handler },
    warns: () =>
      lines
        .filter(([level]) => level === Level.WARN)
        .map(([, message, context]) => [message, context]),
    errors: () =>
      lines
        .filter(([level]) => level === Level.ERROR)
        .map(([, message, context]) => [message, context]),
  };
}

function destination(
  env: Env,
  settings: Partial<Settings> = {},
  consent?: WalkerOS.Consent,
) {
  return {
    code: { ...destinationD8a, env },
    config: { consent, settings: { ...SETTINGS, ...settings } },
  };
}

describe('d8a web destination -- trackers', () => {
  beforeEach(() => {
    resetConsentState();
  });

  it.each<[string, WalkerOS.Consent | undefined]>([
    ['held', { marketing: true }],
    ['active', undefined],
  ])(
    'sends each tracker its own denied default (d8b %s)',
    async (_, consent) => {
      const calls: Call[] = [];
      const env = recordingEnv(calls);
      const { elb } = await startFlow({
        destinations: {
          d8a: destination(env),
          d8b: destination(
            env,
            { globalName: 'd8b', dataLayerName: 'd8bLayer' },
            consent,
          ),
        },
      });

      // A held d8b starts with the event after the grant
      await elb(getEvent('page view'));
      await elb('walker consent', { marketing: true });
      await elb(getEvent('page view'));

      const consentOf = (name: string) =>
        calls
          .filter(
            ([global, command]) => global === name && command === 'consent',
          )
          .map(([, ...args]) => args);
      const expected = [
        ['consent', 'default', FOUR_DENIED],
        [
          'consent',
          'update',
          {
            ad_storage: 'granted',
            ad_user_data: 'granted',
            ad_personalization: 'granted',
          },
        ],
      ];
      expect(consentOf('d8a')).toEqual(expected);
      expect(consentOf('d8b')).toEqual(expected);
    },
  );

  it.each<[string, Array<Record<string, string>>, unknown[]]>([
    [
      'd8a and d8a_b on d8a',
      [{ d8a: 'd8a', d8a_b: 'd8a' }],
      [
        [
          'd8a destinations share the tracker window.d8a',
          expect.objectContaining({ globalName: 'd8a', other: 'd8a' }),
        ],
      ],
    ],
    ['d8a_b on d8b', [{ d8a: 'd8a', d8a_b: 'd8b' }], []],
    ['init twice with id d8a', [{ d8a: 'd8a' }, { d8a: 'd8a' }], []],
  ])('names a shared tracker: %s', async (_, flows, expected) => {
    const env = recordingEnv([]);
    const { logger, warns } = lineLogger();

    for (const globals of flows) {
      const destinations = Object.fromEntries(
        Object.entries(globals).map(([id, globalName]) => [
          id,
          destination(env, { globalName }),
        ]),
      );
      const { elb } = await startFlow({ logger, destinations });
      await elb(getEvent('page view'));
    }

    expect(warns()).toEqual(expected);
  });

  it('sends the default and the update before a microtask runs', async () => {
    const calls: Call[] = [];
    const env = recordingEnv(calls, ([command, target]) => {
      if (command === 'consent' && target === 'default')
        void Promise.resolve().then(() => calls.push(['tick']));
    });
    const { elb } = await startFlow({
      destinations: { d8a: destination(env) },
    });

    await elb(getEvent('page view'));
    await elb('walker consent', { analytics: true });

    expect(
      calls.filter(
        ([first, command]) => first === 'tick' || command === 'consent',
      ),
    ).toEqual([
      ['d8a', 'consent', 'default', FOUR_DENIED],
      ['d8a', 'consent', 'update', { analytics_storage: 'granted' }],
      ['tick'],
    ]);
  });

  it('writes one ERROR that d8a pings on a revocation', async () => {
    const calls: Call[] = [];
    const { logger, errors } = lineLogger();
    const { elb } = await startFlow({
      logger,
      destinations: {
        d8a: destination(recordingEnv(calls), {}, { analytics: true }),
      },
    });

    await elb('walker consent', { analytics: true });
    await elb(getEvent('page view'));
    await elb('walker consent', { analytics: false });

    expect(calls[calls.length - 1]).toEqual([
      'd8a',
      'consent',
      'update',
      { analytics_storage: 'denied' },
    ]);
    expect(errors()).toEqual([
      [
        expect.stringMatching(
          /^d8a sends a consent ping when analytics_storage changes/,
        ),
        expect.objectContaining({ code: 'consent-not-applied' }),
      ],
    ]);
  });
});
