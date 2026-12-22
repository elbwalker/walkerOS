import { startFlow } from '@walkeros/collector';
import type { Logger, WalkerOS } from '@walkeros/core';
import { createEvent, getEvent, Level } from '@walkeros/core';
import { destinationSegment } from '..';
import type { Rules, SegmentAnalytics, SegmentSDK, Settings } from '../types';

describe('segment destination', () => {
  it('passes cdnURL in the load() settings, where Analytics.js reads it', async () => {
    const loads: unknown[][] = [];
    const noop = () => undefined;
    const instance: SegmentAnalytics = {
      track: noop,
      identify: noop,
      group: noop,
      page: noop,
      alias: noop,
      reset: noop,
      setAnonymousId: noop,
    };
    const analytics: SegmentSDK = {
      load: (...args) => {
        loads.push(args);
        return instance;
      },
    };
    const { elb } = await startFlow({
      destinations: {
        segment: {
          code: { ...destinationSegment, env: { analytics } },
          config: {
            settings: { apiKey: 'key', cdnURL: 'https://cdn.example.com' },
          },
        },
      },
    });

    await elb(getEvent('page view'));

    expect(loads).toEqual([
      [
        { writeKey: 'key', cdnURL: 'https://cdn.example.com' },
        { initialPageview: false, useQueryString: false },
      ],
    ]);
  });

  it('writes one DEBUG line naming the event and the mapping key for a declared skip', async () => {
    const lines: Array<[Level, string, unknown]> = [];
    const handler: Logger.Handler = (level, message, context) => {
      lines.push([level, message, context]);
    };
    const noop = () => undefined;
    const instance: SegmentAnalytics = {
      track: noop,
      identify: noop,
      group: noop,
      page: noop,
      alias: noop,
      reset: noop,
      setAnonymousId: noop,
    };
    const analytics: SegmentSDK = { load: () => instance };
    const { elb } = await startFlow({
      logger: { level: 'DEBUG', handler },
      destinations: {
        segment: {
          code: { ...destinationSegment, env: { analytics } },
          config: {
            settings: { apiKey: 'key' },
            mapping: {
              company: {
                update: {
                  silent: true,
                  settings: { group: { map: { groupId: 'data.none' } } },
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
        'Segment skipped group: group resolved to nothing',
        expect.objectContaining({ event: 'company update' }),
      ],
    ]);
  });
});

describe('segment destination rule data', () => {
  it('reports a rule data that is not an object once and sends the event without it', async () => {
    const run = async (rule: object) => {
      const calls: unknown[][] = [];
      const lines: Array<[Level, string, unknown]> = [];
      const handler: Logger.Handler = (level, message, context) => {
        lines.push([level, message, context]);
      };
      const noop = () => undefined;
      const instance: SegmentAnalytics = {
        track: (...args: unknown[]) => {
          calls.push(args);
        },
        identify: noop,
        group: noop,
        page: noop,
        alias: noop,
        reset: noop,
        setAnonymousId: noop,
      };
      const analytics: SegmentSDK = { load: () => instance };
      const { elb } = await startFlow({
        logger: { handler },
        destinations: {
          segment: {
            code: { ...destinationSegment, env: { analytics } },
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

describe('segment destination load options and delivery', () => {
  const setup = async (settings: object, answer?: unknown) => {
    const loads: unknown[][] = [];
    const lines: Array<[Level, string, unknown]> = [];
    const handler: Logger.Handler = (level, message, context) => {
      lines.push([level, message, context]);
    };
    const noop = () => undefined;
    const instance: SegmentAnalytics = {
      track: () => Promise.resolve(answer),
      identify: noop,
      group: noop,
      page: noop,
      alias: noop,
      reset: noop,
      setAnonymousId: noop,
    };
    const analytics: SegmentSDK = {
      load: (...args) => {
        loads.push(args);
        return instance;
      },
    };
    const { elb } = await startFlow({
      logger: { handler },
      destinations: {
        segment: {
          code: { ...destinationSegment, env: { analytics } },
          config: { settings: { apiKey: 'key', ...settings } },
        },
      },
    });
    return { elb, loads, lines };
  };

  it.each([
    [
      { All: false, Mixpanel: true },
      { All: false, Mixpanel: true, 'Segment.io': true },
    ],
    [
      { All: false, 'Segment.io': false },
      { All: false, 'Segment.io': false },
    ],
    [
      { All: true, Mixpanel: false },
      { All: true, Mixpanel: false },
    ],
  ])('loads integrations %j', async (integrations, expected) => {
    const { elb, loads } = await setup({ integrations });

    await elb(getEvent('product view'));

    expect(loads).toEqual([
      [
        { writeKey: 'key' },
        {
          initialPageview: false,
          useQueryString: false,
          integrations: expected,
        },
      ],
    ]);
  });

  it('reads the query string only when the setting asks for it', async () => {
    const { elb, loads } = await setup({ useQueryString: true });

    await elb(getEvent('product view'));

    expect(loads[0][1]).toEqual({
      initialPageview: false,
      useQueryString: true,
    });
  });

  it.each([
    [
      'refused by Segment',
      new Error('Non-retryable error: 400'),
      'Non-retryable error: 400',
    ],
    [
      'dropped in Analytics.js',
      { retry: false, type: 'middleware_cancellation', reason: 'dropped' },
      'dropped',
    ],
  ])('failed delivery: one ERROR line (%s)', async (_name, reason, error) => {
    const { elb, lines } = await setup(
      {},
      { failedDelivery: () => ({ reason }) },
    );

    const results = [
      await elb(getEvent('product view')),
      await elb(getEvent('product view')),
    ];

    expect(results.map(({ ok }) => ok)).toEqual([true, true]);
    expect(lines.filter(([level]) => level === Level.ERROR)).toEqual([
      [
        Level.ERROR,
        expect.stringContaining('Segment did not deliver the event'),
        expect.objectContaining({
          code: 'vendor-error',
          event: 'product view',
          error,
        }),
      ],
    ]);
  });

  it('writes no line for an event delivered or kept in the retry buffer', async () => {
    const { elb, lines } = await setup({}, { failedDelivery: () => undefined });

    await elb(getEvent('product view'));

    expect(lines.filter(([level]) => level === Level.ERROR)).toEqual([]);
  });
});

describe('segment identity', () => {
  const granted = getEvent('page view', { consent: { marketing: true } });
  const withdrawn = getEvent('page view', { consent: {} });
  const login = getEvent('user login', { consent: { marketing: true } });
  const logout = createEvent({ name: 'user logout', user: {} });
  const identify = {
    map: { userId: { key: 'user.id', consent: { marketing: true } } },
  };

  it.each<
    [string, Partial<Settings>, Rules, WalkerOS.Event[], Array<string[]>]
  >([
    [
      'releases an id settings.identify set, once, when it stops resolving',
      { identify },
      {},
      [granted, withdrawn, withdrawn, granted],
      [
        ['identify', 'us3r'],
        ['track', 'page view'],
        ['reset'],
        ['track', 'page view'],
        ['track', 'page view'],
        ['identify', 'us3r'],
        ['track', 'page view'],
      ],
    ],
    [
      'assigns the group again after the release',
      { identify, group: { map: { groupId: { value: 'c1' } } } },
      {},
      [granted, withdrawn, withdrawn],
      [
        ['identify', 'us3r'],
        ['group', 'c1'],
        ['track', 'page view'],
        ['reset'],
        ['group', 'c1'],
        ['track', 'page view'],
        ['track', 'page view'],
      ],
    ],
    [
      'releases nothing when no id was set',
      { identify },
      {},
      [withdrawn],
      [['track', 'page view']],
    ],
    [
      'keeps the id of a login rule on events without that rule',
      { identify: { map: { other: 'user.device' } } },
      { user: { login: { settings: { identify } } } },
      [login, withdrawn],
      [
        ['identify', 'us3r'],
        ['track', 'user login'],
        ['track', 'page view'],
      ],
    ],
    [
      'releases once on an event with a reset rule',
      { identify },
      { user: { logout: { silent: true, settings: { reset: true } } } },
      [granted, logout, withdrawn],
      [
        ['identify', 'us3r'],
        ['track', 'page view'],
        ['reset'],
        ['track', 'page view'],
      ],
    ],
    [
      'sends numbers as text',
      {
        identify: {
          map: { userId: { value: 12345 }, anonymousId: { value: 678 } },
        },
      },
      {},
      [granted],
      [
        ['setAnonymousId', '678'],
        ['identify', '12345'],
        ['track', 'page view'],
      ],
    ],
  ])('%s', async (_, settings, mapping, events, expected) => {
    const calls: unknown[][] = [];
    const noop = () => undefined;
    const instance: SegmentAnalytics = {
      track: (name) => void calls.push(['track', name]),
      identify: (userId) => void calls.push(['identify', userId]),
      group: (groupId) => void calls.push(['group', groupId]),
      page: noop,
      alias: noop,
      reset: () => void calls.push(['reset']),
      setAnonymousId: (id) => void calls.push(['setAnonymousId', id]),
    };
    const { elb } = await startFlow({
      destinations: {
        segment: {
          code: {
            ...destinationSegment,
            env: { analytics: { load: () => instance } },
          },
          config: { settings: { apiKey: 'key', ...settings }, mapping },
        },
      },
    });

    for (const event of events) await elb(event);

    expect(calls).toEqual(expected);
  });
});
