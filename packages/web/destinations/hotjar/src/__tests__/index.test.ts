import { startFlow } from '@walkeros/collector';
import type { Logger, Mapping as WalkerOSMapping } from '@walkeros/core';
import { createEvent, getEvent, Level } from '@walkeros/core';
import { mockScriptDocument } from '@walkeros/web-core/dev';
import { destinationHotjar } from '..';
import type { HotjarSDK, Mapping, Settings } from '../types';

function recordingHotjar(calls: unknown[][]): HotjarSDK {
  const record =
    (name: string) =>
    (...args: unknown[]) => {
      calls.push([name, ...args]);
      return true;
    };
  return {
    init: record('init'),
    event: record('event'),
    identify: record('identify'),
    stateChange: record('stateChange'),
    isReady: () => true,
  };
}

/** The WARN lines a flow's logger writes. */
function warnLogger() {
  const warns: string[] = [];
  const handler: Logger.Handler = (level, message) => {
    if (level === Level.WARN) warns.push(message);
  };
  return { logger: { level: 'DEBUG' as const, handler }, warns };
}

const startsWith = (text: string) =>
  expect.stringMatching(new RegExp(`^${text.replace(/[()]/g, '\\$&')}`));

describe('hotjar destination', () => {
  beforeEach(() => {
    delete window.hj;
    delete window._hjSettings;
  });

  it('fails pushes with vendor-not-loaded once the Hotjar script failed to load', async () => {
    const { elb } = await startFlow({
      destinations: {
        hotjar: {
          code: destinationHotjar,
          config: { settings: { siteId: 1234567 } },
        },
      },
    });

    expect((await elb(getEvent('page view'))).ok).toBe(true);
    const script = document.querySelector(
      'script[src="https://static.hotjar.com/c/hotjar-1234567.js?sv=6"]',
    );
    expect(script?.hasAttribute('data-walkeros-vendor')).toBe(true);
    script?.dispatchEvent(new Event('error'));

    const result = await elb(getEvent('product view'));
    expect(result.ok).toBe(false);
    expect(result.failed?.hotjar?.reason).toMatchObject({
      code: 'vendor-not-loaded',
    });
  });

  it.each<[string, number, string[]]>([
    [
      'another site',
      1234567,
      [
        'Hotjar site 1234567 already runs on this page: site 7654321 is not loaded',
      ],
    ],
    ['the same site', 7654321, []],
  ])(
    "warns once for the page's own Hotjar of %s and adds no second script",
    async (_, hjid, expected) => {
      const queue: unknown[] = [];
      window.hj = Object.assign(
        (...args: unknown[]) => {
          queue.push(args);
        },
        { q: queue },
      );
      window._hjSettings = { hjid, hjsv: 6, hjdebug: false };
      const page = mockScriptDocument();
      const { logger, warns } = warnLogger();
      const { elb } = await startFlow({
        logger,
        destinations: {
          hotjar: {
            code: { ...destinationHotjar, env: { document: page } },
            config: { settings: { siteId: 7654321 } },
          },
        },
      });

      await elb(getEvent('page view'));
      await elb(getEvent('page view'));

      expect(warns).toEqual(expected);
      expect(page.querySelectorAll('script')).toEqual([]);
      expect(queue).toEqual([
        ['event', 'page view'],
        ['event', 'page view'],
      ]);
    },
  );

  it('fails a Hotjar call that answers false as vendor-not-ready, not retryable', async () => {
    const { elb } = await startFlow({
      destinations: {
        hotjar: {
          code: {
            ...destinationHotjar,
            env: {
              hotjar: { ...recordingHotjar([]), event: () => false },
              document: mockScriptDocument(),
            },
          },
          config: { settings: { siteId: 1234567 } },
        },
      },
    });

    const result = await elb(getEvent('page view'));
    expect(result.failed?.hotjar?.reason).toMatchObject({
      code: 'vendor-not-ready',
      retryable: false,
    });
  });

  it.each<[string, WalkerOSMapping.Rule<Mapping>, unknown[][], string[]]>([
    [
      'attributes without a user id',
      {
        silent: true,
        settings: { identify: { map: { variant: 'data.variant' } } },
      },
      [['identify', null, { variant: 'b' }]],
      [],
    ],
    [
      'a user id that is a number',
      {
        silent: true,
        settings: { identify: { map: { userId: 'data.number' } } },
      },
      [['identify', 42, {}]],
      ['Hotjar identify userId is no string'],
    ],
    [
      'an attribute that is a list',
      {
        silent: true,
        settings: {
          identify: { map: { userId: 'user.id', tags: 'data.tags' } },
        },
      },
      [['identify', 'us3r', { tags: ['a'] }]],
      ['Hotjar identify attribute tags is no string, number or boolean'],
    ],
    [
      'a name outside the documented characters',
      { name: 'form submit (newsletter)' },
      [['event', 'form submit (newsletter)']],
      ['Hotjar event name outside its documented characters'],
    ],
    [
      'a rule with data',
      { data: 'data.variant' },
      [['event', 'product view']],
      ['Hotjar events take a name only: the mapped data is not sent'],
    ],
  ])(
    'sends to Hotjar as mapped and reports what it cannot take: %s',
    async (_, rule, expected, warnings) => {
      const calls: unknown[][] = [];
      const { logger, warns } = warnLogger();
      const { elb } = await startFlow({
        logger,
        destinations: {
          hotjar: {
            code: {
              ...destinationHotjar,
              env: {
                hotjar: recordingHotjar(calls),
                document: mockScriptDocument(),
              },
            },
            config: {
              settings: { siteId: 1234567 },
              mapping: { product: { view: rule } },
            },
          },
        },
      });

      const result = await elb(
        createEvent({
          name: 'product view',
          data: { variant: 'b', number: 42, tags: ['a'] },
        }),
      );

      expect(result.ok).toBe(true);
      expect(calls.slice(1)).toEqual(expected);
      expect(warns).toEqual(warnings.map(startsWith));
    },
  );

  it.each<[string, Settings, string]>([
    [
      'another site',
      { siteId: 2222 },
      'hotjar already runs on this page for 1111, not 2222',
    ],
    [
      'the same site with a nonce',
      { siteId: 1111, nonce: 'n0nce-value' },
      'hotjar already runs on this page for 1111 with other options',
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
              ...destinationHotjar,
              env: { hotjar: recordingHotjar(first), document: page },
            },
            config: { settings: { siteId: 1111 } },
          },
          second: {
            code: {
              ...destinationHotjar,
              env: { hotjar: recordingHotjar(second), document: page },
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
      expect(first).toContainEqual(['event', 'page view']);
      expect(second).toEqual([]);
    },
  );
});
