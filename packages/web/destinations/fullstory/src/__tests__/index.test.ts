import { startFlow } from '@walkeros/collector';
import type { Logger } from '@walkeros/core';
import { createEvent, getEvent, Level } from '@walkeros/core';
import { destinationFullStory } from '..';
import { mockScriptDocument } from '@walkeros/web-core/dev';
import type { FullStorySDK, Settings } from '../types';

function recordingFS(calls: unknown[][]): FullStorySDK {
  const record =
    (name: string) =>
    (...args: unknown[]) => {
      calls.push([name, ...args]);
    };
  return {
    init: record('init'),
    trackEvent: record('trackEvent'),
    setIdentity: record('setIdentity'),
    setProperties: record('setProperties'),
    shutdown: record('shutdown'),
    start: record('start'),
  };
}

describe('fullstory destination', () => {
  it('stops capture on a revocation without settings.consent when the destination is consent-gated', async () => {
    const calls: unknown[][] = [];
    const { elb } = await startFlow({
      destinations: {
        fullstory: {
          code: {
            ...destinationFullStory,
            env: { fullstory: recordingFS(calls) },
          },
          config: { consent: { analytics: true }, settings: { orgId: 'o-1' } },
        },
      },
    });

    await elb('walker consent', { analytics: true });
    await elb(getEvent('page view'));
    await elb('walker consent', { analytics: false });

    expect(calls).toEqual([
      ['init', { orgId: 'o-1' }],
      ['start'],
      ['trackEvent', { name: 'page view', properties: {} }],
      ['shutdown'],
    ]);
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
        fullstory: {
          code: {
            ...destinationFullStory,
            env: { fullstory: recordingFS(calls) },
          },
          config: {
            settings: { orgId: 'o-1' },
            mapping: {
              company: {
                update: {
                  silent: true,
                  settings: { identify: { map: { uid: 'data.none' } } },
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
        'FullStory skipped setIdentity: identify resolved to nothing',
        expect.objectContaining({ event: 'company update' }),
      ],
    ]);
  });

  it.each<[string, Settings, string]>([
    [
      'another org',
      { orgId: 'second-org' },
      'fullstory already runs on this page for first-org, not second-org',
    ],
    [
      'the same org with another host',
      { orgId: 'first-org', host: 'eu1.fullstory.com' },
      'fullstory already runs on this page for first-org with other options',
    ],
  ])(
    'fails the init of a second destination with %s with config and keeps the first delivering',
    async (_, settings, message) => {
      const page = mockScriptDocument();
      const first: unknown[][] = [];
      const second: unknown[][] = [];
      const { elb } = await startFlow({
        destinations: {
          first: {
            code: {
              ...destinationFullStory,
              env: { fullstory: recordingFS(first), document: page },
            },
            config: { settings: { orgId: 'first-org' } },
          },
          second: {
            code: {
              ...destinationFullStory,
              env: { fullstory: recordingFS(second), document: page },
            },
            config: { settings },
          },
        },
      });

      const result = await elb(getEvent('page view'));

      expect(Object.keys(result.done ?? {})).toEqual(['first']);
      expect(result.failed?.second?.reason).toMatchObject({
        code: 'config',
        message,
      });
      expect(first).toContainEqual([
        'trackEvent',
        { name: 'page view', properties: {} },
      ]);
      expect(second).toEqual([]);
    },
  );
});
