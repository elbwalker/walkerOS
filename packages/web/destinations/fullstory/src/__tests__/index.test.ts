import { startFlow } from '@walkeros/collector';
import type { Logger } from '@walkeros/core';
import { createEvent, getEvent, Level } from '@walkeros/core';
import { destinationFullStory } from '..';
import { mockScriptDocument } from '@walkeros/web-core/dev';
import type { FullStorySDK, Rule, Settings } from '../types';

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

/** The lines a flow writes at one level. */
function linesAt(level: Level) {
  const lines: string[] = [];
  const handler: Logger.Handler = (at, message) => {
    if (at === level) lines.push(message);
  };
  return { lines, handler };
}

describe('fullstory destination', () => {
  afterEach(() => {
    Reflect.deleteProperty(window, 'FS');
  });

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

  it.each<[string, Settings['consent'], unknown[][], unknown[][]]>([
    [
      'a table that only sets the flag',
      { marketing: 'consent' },
      [['start']],
      [['shutdown']],
    ],
    [
      'one key with both actions',
      { analytics: ['capture', 'consent'] },
      [['start'], ['setIdentity', { consent: true }]],
      [['shutdown'], ['setIdentity', { consent: false }]],
    ],
  ])(
    'stops and starts capture on the required consent and applies the table on top: %s',
    async (_, consent, granted, revoked) => {
      const calls: unknown[][] = [];
      const { elb } = await startFlow({
        destinations: {
          fullstory: {
            code: {
              ...destinationFullStory,
              env: { fullstory: recordingFS(calls) },
            },
            config: {
              consent: { analytics: true },
              settings: { orgId: 'o-1', consent },
            },
          },
        },
      });

      await elb('walker consent', { analytics: true });
      const grant = calls.splice(0).filter(([name]) => name !== 'init');
      await elb('walker consent', { analytics: false });

      expect(grant).toEqual(granted);
      expect(calls).toEqual(revoked);
    },
  );

  it('applies startCaptureManually by shutdown and warns per setting when FullStory already runs', async () => {
    Object.assign(window, { FS: () => undefined });
    const { lines, handler } = linesAt(Level.WARN);
    const calls: unknown[][] = [];
    const { elb } = await startFlow({
      logger: { level: 'DEBUG', handler },
      destinations: {
        fullstory: {
          code: {
            ...destinationFullStory,
            env: {
              fullstory: recordingFS(calls),
              document: mockScriptDocument(),
            },
          },
          config: {
            settings: {
              orgId: 'o-2',
              cookieDomain: 'example.com',
              startCaptureManually: true,
              consent: { analytics: 'capture' },
            },
          },
        },
      },
    });

    await elb('walker consent', { analytics: true });

    expect(calls).toEqual([
      [
        'init',
        {
          orgId: 'o-2',
          cookieDomain: 'example.com',
          startCaptureManually: true,
        },
      ],
      ['shutdown'],
      ['start'],
    ]);
    expect(lines).toEqual([
      'FullStory orgId not applied: FullStory already runs',
      'FullStory cookieDomain not applied: FullStory already runs',
      'FullStory startCaptureManually applied by shutdown',
    ]);
  });

  it('warns that startCaptureManually without a consent route never starts capture', async () => {
    const { lines, handler } = linesAt(Level.WARN);
    const { elb } = await startFlow({
      logger: { level: 'DEBUG', handler },
      destinations: {
        fullstory: {
          code: {
            ...destinationFullStory,
            env: { fullstory: recordingFS([]), document: mockScriptDocument() },
          },
          config: { settings: { orgId: 'o-1', startCaptureManually: true } },
        },
      },
    });

    await elb(getEvent('page view'));

    expect(lines).toEqual([
      'FullStory startCaptureManually: nothing calls start without config.consent or a "capture" key',
    ]);
  });

  it('identifies once per person and releases the uid when identify stops resolving', async () => {
    const { lines, handler } = linesAt(Level.DEBUG);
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
            settings: { orgId: 'o-1', identify: { map: { uid: 'user.id' } } },
          },
        },
      },
    });

    await elb(getEvent('page view'));
    await elb(getEvent('product view'));
    await elb(createEvent({ name: 'user logout', user: {} }));
    await elb(getEvent('page view', { user: { id: 'u-2' } }));

    expect(
      calls.filter(([name]) => name === 'setIdentity').map(([, opts]) => opts),
    ).toEqual([{ uid: 'us3r' }, { anonymous: true }, { uid: 'u-2' }]);
    expect(
      lines.filter(
        (line) => line === 'FullStory skipped setIdentity: identify unchanged',
      ),
    ).toHaveLength(1);
  });

  it.each<[string, Rule, unknown[], string]>([
    [
      'a uid that is no string',
      { settings: { identify: { map: { uid: { value: 42 } } } } },
      ['setIdentity', { uid: 42 }],
      'FullStory identify uid is no string',
    ],
    [
      'properties that are no object',
      {
        settings: {
          identify: { map: { uid: 'user.id', properties: 'data.name' } },
        },
      },
      ['setIdentity', { uid: 'us3r', properties: 'Jane' }],
      'FullStory identify properties is no object',
    ],
    [
      'a set that is no object',
      { settings: { set: 'data.name' } },
      ['setProperties', { type: 'user', properties: 'Jane' }],
      'FullStory set is no object',
    ],
  ])(
    'sends FullStory identity values as mapped: %s',
    async (_, rule, call, warning) => {
      const { lines, handler } = linesAt(Level.WARN);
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
              mapping: { user: { login: rule } },
            },
          },
        },
      });

      const result = await elb(
        createEvent({ name: 'user login', data: { name: 'Jane' } }),
      );

      expect(result.ok).toBe(true);
      expect(calls).toContainEqual(call);
      expect(lines).toEqual([expect.stringMatching(new RegExp(`^${warning}`))]);
    },
  );
});
