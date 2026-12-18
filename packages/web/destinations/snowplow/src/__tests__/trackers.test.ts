import { startFlow } from '@walkeros/collector';
import { getEvent } from '@walkeros/core';
import { mockScriptDocument } from '@walkeros/web-core/dev';
import { destinationSnowplow } from '..';
import type {
  Env,
  Settings,
  SnowplowFunction,
  TrackerFunctions,
} from '../types';

describe('snowplow trackers on one page', () => {
  const event = getEvent('page view');

  const flow = (env: Env, ...setups: Settings[]) =>
    startFlow({
      destinations: Object.fromEntries(
        setups.map((settings, i) => [
          `snowplow${i}`,
          {
            code: { ...destinationSnowplow, env },
            config: { settings: { pageViewEvent: 'page view', ...settings } },
          },
        ]),
      ),
    });

  const page = () => {
    const calls: unknown[][] = [];
    const snowplow: SnowplowFunction = Object.assign(
      (...args: unknown[]) => {
        calls.push(args);
      },
      { q: [] },
    );
    const env: Env = { window: { snowplow }, document: mockScriptDocument() };
    return { env, calls };
  };

  test('two sp.js destinations with two collectors each send only to their own tracker', async () => {
    const { env, calls } = page();
    const { elb } = await flow(
      env,
      { collectorUrl: 'https://a.example.com', trackerName: 'a' },
      { collectorUrl: 'https://b.example.com', trackerName: 'b' },
    );

    await elb(event);

    expect(
      calls
        .map(([method]) => method)
        .filter((method) => method !== 'newTracker')
        .sort(),
    ).toEqual(['trackPageView:a', 'trackPageView:b']);
  });

  test('two npm tracker destinations with two collectors each send only to their own tracker', async () => {
    const trackPageView = jest.fn();
    const tracker: TrackerFunctions = {
      newTracker: jest.fn(),
      trackSelfDescribingEvent: jest.fn(),
      trackPageView,
    };
    const { elb } = await flow(
      page().env,
      { collectorUrl: 'https://a.example.com', trackerName: 'a', tracker },
      { collectorUrl: 'https://b.example.com', trackerName: 'b', tracker },
    );

    await elb(event);

    expect(
      trackPageView.mock.calls.map(([, trackers]) => trackers).sort(),
    ).toEqual([['a'], ['b']]);
  });

  test.each<[string, Settings, Settings, string]>([
    [
      'another collector',
      { collectorUrl: 'https://a.example.com', trackerName: 'sp' },
      { collectorUrl: 'https://b.example.com', trackerName: 'sp' },
      'snowplow:sp already runs on this page for https://a.example.com, not https://b.example.com',
    ],
    [
      'another tracker option',
      {
        collectorUrl: 'https://a.example.com',
        trackerName: 'sp',
        appId: 'shop',
      },
      {
        collectorUrl: 'https://a.example.com',
        trackerName: 'sp',
        appId: 'blog',
      },
      'snowplow:sp already runs on this page for https://a.example.com with other options',
    ],
  ])(
    'a second destination on the same trackerName with %s fails init with config',
    async (_, first, second, message) => {
      const { env, calls } = page();
      const { elb } = await flow(env, first, second);

      const result = await elb(event);

      expect(Object.keys(result.done ?? {})).toEqual(['snowplow0']);
      expect(result.failed?.snowplow1?.reason).toMatchObject({
        code: 'config',
        message,
      });
      expect(calls.filter(([method]) => method === 'newTracker')).toHaveLength(
        1,
      );
    },
  );

  test('a first destination that fails its own config leaves the tracker name to the next', async () => {
    const { env } = page();
    const tracker: TrackerFunctions = {
      newTracker: jest.fn(),
      trackSelfDescribingEvent: jest.fn(),
    };
    const { elb } = await flow(
      env,
      {
        collectorUrl: 'https://a.example.com',
        trackerName: 'sp',
        tracker,
        plugins: [
          {
            url: 'https://cdn.example.com/link-click.js',
            name: ['snowplowLinkClickTracking', 'LinkClickTrackingPlugin'],
          },
        ],
      },
      { collectorUrl: 'https://b.example.com', trackerName: 'sp' },
    );

    const result = await elb(event);

    expect(result.failed?.snowplow0?.reason).toMatchObject({ code: 'config' });
    expect(Object.keys(result.done ?? {})).toEqual(['snowplow1']);
  });

  test('a second destination with the same tracker setup sends too', async () => {
    const { env } = page();
    const setup = {
      collectorUrl: 'https://a.example.com',
      trackerName: 'sp',
      appId: 'shop',
    };
    const { elb } = await flow(env, setup, setup);

    const result = await elb(event);

    expect(Object.keys(result.done ?? {}).sort()).toEqual([
      'snowplow0',
      'snowplow1',
    ]);
  });
});
