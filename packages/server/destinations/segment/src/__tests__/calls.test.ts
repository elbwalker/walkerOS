import { startFlow } from '@walkeros/collector';
import type { Logger, WalkerOS } from '@walkeros/core';
import { createEvent, createIngest, Level } from '@walkeros/core';
import { destinationSegment } from '..';
import type { PartialConfig, SegmentAnalyticsMock, Settings } from '../types';

type Call = [method: string, params: Record<string, unknown>];

/** A client that delivers every call and records it. */
function recording(): { analytics: SegmentAnalyticsMock; calls: Call[] } {
  const calls: Call[] = [];
  const method =
    (name: string) =>
    (params: Record<string, unknown>, callback?: () => void) => {
      calls.push([name, params]);
      callback?.();
    };
  return {
    calls,
    analytics: {
      track: method('track'),
      identify: method('identify'),
      group: method('group'),
      page: method('page'),
      screen: method('screen'),
      flush: () => Promise.resolve(),
      closeAndFlush: () => Promise.resolve(),
    },
  };
}

/** A flow with one Segment destination; every WARN line is kept. */
async function flowWith(
  settings: Partial<Settings>,
  config: Omit<PartialConfig, 'settings'> = {},
) {
  const { analytics, calls } = recording();
  const warns: Array<[string, unknown]> = [];
  const handler: Logger.Handler = (level, message, context) => {
    if (level === Level.WARN) warns.push([message, context]);
  };
  const { collector } = await startFlow({
    logger: { level: 'WARN', handler },
    destinations: {
      segment: {
        code: destinationSegment,
        config: { settings: { writeKey: 'w', ...settings }, ...config },
        env: { analytics },
      },
    },
  });
  const push = async (events: WalkerOS.DeepPartialEvent[]) => {
    for (const event of events) await collector.push(event);
    await collector.command('flush');
  };
  return { collector, calls, warns, push };
}

const named = (calls: Call[], method: string) =>
  calls.filter(([name]) => name === method).map(([, params]) => params);

describe('segment identify and group per visitor', () => {
  it('identifies each anonymous visitor whose traits equal the previous one', async () => {
    const { push, calls } = await flowWith({
      identify: { map: { traits: { map: { plan: 'data.plan' } } } },
    });

    await push(
      ['visitor-1', 'visitor-2'].map((session) =>
        createEvent({
          name: 'product view',
          user: { session },
          data: { plan: 'free' },
        }),
      ),
    );

    expect(named(calls, 'identify').map((p) => p.anonymousId)).toEqual([
      'visitor-1',
      'visitor-2',
    ]);
  });

  it('groups each user of one group', async () => {
    const { push, calls } = await flowWith(
      {},
      {
        mapping: {
          company: {
            update: {
              silent: true,
              settings: { group: { map: { groupId: 'data.company' } } },
            },
          },
        },
      },
    );

    await push(
      ['user-a', 'user-b', 'user-a'].map((id) =>
        createEvent({
          name: 'company update',
          user: { id },
          data: { company: 'acme' },
        }),
      ),
    );

    expect(named(calls, 'group').map((p) => p.userId)).toEqual([
      'user-a',
      'user-b',
      'user-a',
    ]);
  });
});

describe('segment ids as mapped', () => {
  it.each([
    [
      'userId',
      { userId: 'data.uid' },
      { data: { uid: 42 } },
      'track',
      { userId: 42 },
    ],
    [
      'groupId',
      { group: { map: { groupId: 'data.gid' } } },
      { data: { gid: 9 } },
      'group',
      { groupId: 9 },
    ],
  ])(
    'sends a %s that is no string as mapped, with one WARN',
    async (field, settings, event, method, sent) => {
      const { push, calls, warns } = await flowWith(settings);

      await push([
        createEvent({
          name: 'product view',
          user: { session: 's3ss10n' },
          ...event,
        }),
      ]);

      expect(named(calls, method)).toEqual([expect.objectContaining(sent)]);
      expect(warns).toEqual([
        [
          expect.stringMatching(
            /^Segment got mapped values outside its documented type/,
          ),
          expect.objectContaining({ code: 'mapping', error: field }),
        ],
      ]);
    },
  );
});

describe('segment mapped context', () => {
  it.each([
    ['a single push', { batch: undefined }],
    ['a batch', {}],
  ])('resolves context.ip from ingest.ip in %s', async (_, config) => {
    const { collector, calls } = await flowWith(
      { context: { map: { ip: ['ingest.ip', 'event.user.ip'] } } },
      config,
    );

    await collector.push(
      createEvent({
        name: 'product view',
        user: { id: 'us3r', ip: '192.0.2.1' },
      }),
      { ingest: { ...createIngest('test'), ip: '203.0.113.7' } },
    );
    await collector.command('flush');

    expect(named(calls, 'track')).toEqual([
      expect.objectContaining({ context: { ip: '203.0.113.7' } }),
    ]);
  });
});
