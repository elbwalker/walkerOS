import { startFlow } from '@walkeros/collector';
import type { Logger, Mapping as WalkerOSMapping } from '@walkeros/core';
import { createEvent, getEvent, Level } from '@walkeros/core';
import { destinationClarity } from '..';
import { mockScriptDocument } from '@walkeros/web-core/dev';
import type { ClaritySDK, Mapping } from '../types';

function recordingClarity(calls: unknown[][]): ClaritySDK {
  const record =
    (name: string) =>
    (...args: unknown[]) => {
      calls.push([name, ...args]);
    };
  return {
    init: record('init'),
    identify: record('identify'),
    setTag: record('setTag'),
    event: record('event'),
    consentV2: record('consentV2'),
    upgrade: record('upgrade'),
  };
}

/** The lines a flow's logger writes, from DEBUG up. */
function lineLogger() {
  const lines: Array<[Level, string]> = [];
  const handler: Logger.Handler = (level, message) => {
    lines.push([level, message]);
  };
  return {
    logger: { level: 'DEBUG' as const, handler },
    lines,
    warns: () =>
      lines.filter(([level]) => level === Level.WARN).map(([, line]) => line),
    errors: () =>
      lines.filter(([level]) => level === Level.ERROR).map(([, line]) => line),
  };
}

const startsWith = (text: string) =>
  expect.stringMatching(new RegExp(`^${text}`));

describe('clarity destination', () => {
  beforeEach(() => {
    delete window.clarity;
  });

  it('passes a revocation to Clarity without settings.consent when the destination is consent-gated', async () => {
    const calls: unknown[][] = [];
    const { elb } = await startFlow({
      destinations: {
        clarity: {
          code: {
            ...destinationClarity,
            env: {
              clarity: recordingClarity(calls),
              document: mockScriptDocument(),
            },
          },
          config: {
            consent: { marketing: true },
            settings: { apiKey: 'gated' },
          },
        },
      },
    });

    await elb('walker consent', { marketing: true });
    await elb(getEvent('page view'));
    await elb('walker consent', { marketing: false });

    expect(calls).toEqual([
      ['init', 'gated'],
      ['consentV2', { analytics_Storage: 'granted' }],
      ['event', 'page view'],
      ['consentV2', { analytics_Storage: 'denied', ad_Storage: 'denied' }],
    ]);
  });

  it('never grants ad storage from an analytics-only grant without settings.consent', async () => {
    const calls: unknown[][] = [];
    const { elb } = await startFlow({
      destinations: {
        clarity: {
          code: {
            ...destinationClarity,
            env: {
              clarity: recordingClarity(calls),
              document: mockScriptDocument(),
            },
          },
          config: {
            consent: { analytics: true, marketing: true },
            settings: { apiKey: 'analytics-only' },
          },
        },
      },
    });

    await elb('walker consent', { analytics: true, marketing: false });
    await elb(getEvent('page view'));
    await elb('walker consent', { analytics: true });

    const consentCalls = calls.filter(([name]) => name === 'consentV2');
    expect(consentCalls.length).toBeGreaterThan(0);
    for (const [, v2] of consentCalls)
      expect(v2).not.toMatchObject({ ad_Storage: 'granted' });
  });

  it('writes one ERROR that Clarity keeps recording after a revocation of the required consent', async () => {
    const calls: unknown[][] = [];
    const { logger, errors } = lineLogger();
    const { elb } = await startFlow({
      logger,
      destinations: {
        clarity: {
          code: {
            ...destinationClarity,
            env: {
              clarity: recordingClarity(calls),
              document: mockScriptDocument(),
            },
          },
          config: { consent: { marketing: true }, settings: { apiKey: 'rec' } },
        },
      },
    });

    await elb('walker consent', { marketing: true });
    await elb(getEvent('page view'));
    await elb('walker consent', { marketing: false });

    expect(calls[calls.length - 1]).toEqual([
      'consentV2',
      { analytics_Storage: 'denied', ad_Storage: 'denied' },
    ]);
    expect(errors()).toEqual([
      'Clarity keeps recording without cookies until the page unloads',
    ]);
  });

  it.each<[string, WalkerOSMapping.Rule<Mapping>, unknown[], string]>([
    [
      'a tag of 255 characters',
      { settings: { set: { map: { long: 'data.long' } } } },
      ['setTag', 'long', 'x'.repeat(255)],
      'Clarity tag long has 255 characters or more',
    ],
    [
      'a nested tag',
      { settings: { set: { map: { nested: 'data.nested' } } } },
      ['setTag', 'nested', { a: 1 }],
      'Clarity tag nested is no string or list of strings',
    ],
    [
      'an identify customId that is a number',
      { settings: { identify: { map: { customId: 'data.number' } } } },
      ['identify', 42],
      'Clarity identify customId is no string',
    ],
  ])(
    'reports a Clarity value it cannot take: %s',
    async (_, rule, call, warning) => {
      const calls: unknown[][] = [];
      const { logger, warns } = lineLogger();
      const { elb } = await startFlow({
        logger,
        destinations: {
          clarity: {
            code: {
              ...destinationClarity,
              env: {
                clarity: recordingClarity(calls),
                document: mockScriptDocument(),
              },
            },
            config: {
              settings: { apiKey: 'values' },
              mapping: { product: { view: { ...rule, silent: true } } },
            },
          },
        },
      });

      const result = await elb(
        createEvent({
          name: 'product view',
          data: { long: 'x'.repeat(255), nested: { a: 1 }, number: 42 },
        }),
      );

      expect(result.ok).toBe(true);
      expect(calls.slice(1)).toEqual([call]);
      expect(warns()).toEqual([startsWith(warning)]);
    },
  );

  it.each<[string, () => void, string[]]>([
    [
      "the page's own Clarity",
      () => {
        window.clarity = Object.assign(() => {}, { q: [] });
      },
      ['Clarity already runs on this page: project two adds no recording'],
    ],
    ['nothing', () => {}, []],
  ])(
    'warns once when Clarity already runs on the page: %s',
    async (_, page, expected) => {
      page();
      const { logger, warns } = lineLogger();
      const document = mockScriptDocument();
      const { elb } = await startFlow({
        logger,
        destinations: {
          one: {
            code: { ...destinationClarity, env: { document } },
            config: { settings: { apiKey: 'two' } },
          },
          other: {
            code: { ...destinationClarity, env: { document } },
            config: { settings: { apiKey: 'two' } },
          },
        },
      });

      await elb(getEvent('page view'));
      await elb(getEvent('page view'));

      expect(warns()).toEqual(expected);
    },
  );

  it.each<[string, WalkerOSMapping.Value, [Level, string]]>([
    [
      'a string',
      { value: 'vip' },
      [Level.ERROR, 'Clarity settings.set is not an object and sets no tag'],
    ],
    [
      'nothing',
      'data.missing',
      [Level.DEBUG, 'Clarity skipped setTag: set resolved to nothing'],
    ],
  ])('reports settings.set that resolves to %s', async (_, set, line) => {
    const calls: unknown[][] = [];
    const { logger, lines } = lineLogger();
    const { elb } = await startFlow({
      logger,
      destinations: {
        clarity: {
          code: {
            ...destinationClarity,
            env: {
              clarity: recordingClarity(calls),
              document: mockScriptDocument(),
            },
          },
          config: {
            settings: { apiKey: 'set' },
            mapping: { product: { view: { silent: true, settings: { set } } } },
          },
        },
      },
    });

    expect((await elb(getEvent('product view'))).ok).toBe(true);
    expect(calls.slice(1)).toEqual([]);
    expect(
      lines.filter(([, message]) => message.startsWith('Clarity')),
    ).toEqual([line]);
  });

  it('fails pushes with vendor-not-loaded once the Clarity script failed to load', async () => {
    const { elb } = await startFlow({
      destinations: {
        clarity: {
          code: destinationClarity,
          config: { settings: { apiKey: 'blocked' } },
        },
      },
    });

    expect((await elb(getEvent('page view'))).ok).toBe(true);
    const script = document.querySelector(
      'script[src="https://www.clarity.ms/tag/blocked?ref=npm"]',
    );
    expect(script?.hasAttribute('data-walkeros-vendor')).toBe(true);
    script?.dispatchEvent(new Event('error'));

    const result = await elb(getEvent('product view'));
    expect(result.ok).toBe(false);
    expect(result.failed?.clarity?.reason).toMatchObject({
      code: 'vendor-not-loaded',
    });
  });

  it('writes one DEBUG line naming the event and the mapping key for a declared skip', async () => {
    const lines: Array<[Level, string, unknown]> = [];
    const handler: Logger.Handler = (level, message, context) => {
      lines.push([level, message, context]);
    };
    const calls: unknown[][] = [];
    const { elb } = await startFlow({
      logger: { level: 'DEBUG', handler },
      destinations: {
        clarity: {
          code: {
            ...destinationClarity,
            env: {
              clarity: recordingClarity(calls),
              document: mockScriptDocument(),
            },
          },
          config: {
            settings: { apiKey: 'key' },
            mapping: {
              company: {
                update: {
                  silent: true,
                  settings: { set: { map: { page_id: 'data.none' } } },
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
        'Clarity skipped setTag: set resolved to nothing',
        expect.objectContaining({ event: 'company update' }),
      ],
    ]);
  });

  describe('one account per page', () => {
    const flow = (
      second: { consent?: Record<string, boolean> } = {},
      calls: { first: unknown[][]; second: unknown[][] },
    ) => {
      const page = mockScriptDocument();
      return startFlow({
        destinations: {
          first: {
            code: {
              ...destinationClarity,
              env: { clarity: recordingClarity(calls.first), document: page },
            },
            config: { settings: { apiKey: 'first-project' } },
          },
          second: {
            code: {
              ...destinationClarity,
              env: { clarity: recordingClarity(calls.second), document: page },
            },
            config: { ...second, settings: { apiKey: 'second-project' } },
          },
        },
      });
    };

    it('fails the init of a second destination with another project with config and keeps the first delivering', async () => {
      const calls = { first: [] as unknown[][], second: [] as unknown[][] };
      const { elb } = await flow({}, calls);

      const result = await elb(getEvent('page view'));

      expect(Object.keys(result.done ?? {})).toEqual(['first']);
      expect(result.failed?.second?.reason).toMatchObject({
        code: 'config',
        message:
          'clarity already runs on this page for first-project, not second-project',
      });
      expect(calls.first).toContainEqual(['event', 'page view']);
      expect(calls.second).toEqual([]);
    });

    it('fails a second destination that a later consent grant starts, and the first keeps delivering', async () => {
      const calls = { first: [] as unknown[][], second: [] as unknown[][] };
      const { elb } = await flow({ consent: { analytics: true } }, calls);
      await elb(getEvent('page view'));

      await elb('walker consent', { analytics: true });
      const result = await elb(getEvent('page view'));

      expect(Object.keys(result.done ?? {})).toEqual(['first']);
      expect(result.failed?.second?.reason).toMatchObject({ code: 'config' });
      expect(calls.second).toEqual([]);
      expect(calls.first.filter(([name]) => name === 'event')).toHaveLength(2);
    });
  });
});
