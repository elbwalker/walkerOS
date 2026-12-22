import type { Logger, WalkerOS } from '@walkeros/core';
import { startFlow } from '@walkeros/collector';
import { createEvent, getEvent, Level } from '@walkeros/core';
import { destinationHeap } from '..';
import { mockScriptDocument } from '@walkeros/web-core/dev';
import type { HeapSDK, Rule, Rules, Settings } from '../types';

const SRC = 'https://cdn.heapanalytics.com/js/heap-APPID.js';

/** The script `loadVendor` added, once the destination initialized. */
async function injected(src: string): Promise<Element | null> {
  for (let tick = 0; tick < 50; tick++) {
    const script = document.querySelector(`script[src="${src}"]`);
    if (script) return script;
    await new Promise((resolve) => setTimeout(resolve, 1));
  }
  return null;
}

/** The classic SDK's object as it replaces window.heap on load (no start/stopTracking). */
function classicHeap(tracked: string[]): HeapSDK {
  const noop = () => undefined;
  return {
    appid: 'APPID',
    track: (name) => {
      tracked.push(name);
    },
    identify: noop,
    resetIdentity: noop,
    addUserProperties: noop,
    addEventProperties: noop,
    clearEventProperties: noop,
  };
}

/**
 * A Heap snippet's window.heap before Heap loads: an array whose stubs push
 * [name, ...args] onto it. Also records the calls of a push.
 */
function heapSnippet(appid?: string): HeapSDK & unknown[][] {
  const queue: unknown[][] = [];
  const stub =
    (name: string) =>
    (...args: unknown[]) => {
      queue.push([name, ...args]);
    };
  return Object.assign(queue, {
    ...(appid && { appid }),
    track: stub('track'),
    identify: stub('identify'),
    resetIdentity: stub('resetIdentity'),
    addUserProperties: stub('addUserProperties'),
    addEventProperties: stub('addEventProperties'),
    clearEventProperties: stub('clearEventProperties'),
  });
}

/** The lines a flow's logger writes, by level. */
function capture() {
  const lines: Array<[Level, string]> = [];
  const handler: Logger.Handler = (level, message) => {
    lines.push([level, message]);
  };
  const at = (level: Level) =>
    lines.filter(([line]) => line === level).map(([, message]) => message);
  return { handler, at };
}

describe('heap destination', () => {
  beforeEach(() => {
    jest.useRealTimers();
    delete window.heap;
  });

  it('sends the events pushed before the classic SDK loaded once it has, and takes consent commands', async () => {
    const tracked: string[] = [];
    const { elb, collector } = await startFlow({
      destinations: {
        heap: {
          code: destinationHeap,
          config: {
            loadScript: true,
            consent: { analytics: true },
            settings: { appId: 'APPID' },
          },
        },
      },
    });

    // The grant starts the destination, whose consent call waits for the SDK.
    const granted = elb('walker consent', { analytics: true });
    const script = await injected(SRC);
    expect(script?.hasAttribute('data-walkeros-vendor')).toBe(true);
    const first = elb(getEvent('page view'));
    // The SDK read the app id from window.heap and replaces it on load.
    expect(window.heap?.appid).toBe('APPID');
    window.heap = classicHeap(tracked);
    script?.dispatchEvent(new Event('load'));

    await granted;
    expect((await first).ok).toBe(true);
    await elb('walker consent', { analytics: true });
    expect((await elb(getEvent('product view'))).ok).toBe(true);

    expect(tracked).toEqual(['page view', 'product view']);
    expect(collector.status.destinations.heap?.failed ?? 0).toBe(0);
  });

  it('writes disableTextCapture, secureCookie and heapConfig into the loader only with loadScript', async () => {
    const settings = {
      appId: 'APPID',
      secureCookie: true,
      heapConfig: { trackingServer: 'https://heap.example.com' },
    };
    await startFlow({
      destinations: {
        heap: {
          code: {
            ...destinationHeap,
            env: {
              window: { heap: classicHeap([]) },
              document: mockScriptDocument(),
            },
          },
          config: { loadScript: true, settings },
        },
      },
    });
    expect(window.heap).toEqual({
      appid: 'APPID',
      config: {
        disableTextCapture: true,
        secureCookie: true,
        trackingServer: 'https://heap.example.com',
      },
    });

    delete window.heap;
    await startFlow({
      destinations: { heap: { code: destinationHeap, config: { settings } } },
    });
    expect(window.heap).toBeUndefined();
  });

  it.each<[string, Settings, string]>([
    [
      'another app',
      { appId: 'second-app' },
      'heap already runs on this page for first-app, not second-app',
    ],
    [
      'the same app with text capture on',
      { appId: 'first-app', disableTextCapture: false },
      'heap already runs on this page for first-app with other options',
    ],
  ])(
    'fails the init of a second destination with %s with config and keeps the first delivering',
    async (_, settings, message) => {
      const page = mockScriptDocument();
      const first: string[] = [];
      const second: string[] = [];
      const { elb } = await startFlow({
        destinations: {
          first: {
            code: {
              ...destinationHeap,
              env: { window: { heap: classicHeap(first) }, document: page },
            },
            config: { loadScript: true, settings: { appId: 'first-app' } },
          },
          second: {
            code: {
              ...destinationHeap,
              env: { window: { heap: classicHeap(second) }, document: page },
            },
            config: { loadScript: true, settings },
          },
        },
      });

      const result = await elb(getEvent('page view'));

      expect(Object.keys(result.done ?? {})).toEqual(['first']);
      expect(result.failed?.second?.reason).toMatchObject({
        code: 'config',
        message,
      });
      expect(first).toEqual(['page view']);
      expect(second).toEqual([]);
    },
  );

  it('switches the classic Heap SDK by heap.loaded on revocation and grant', async () => {
    const heap: HeapSDK = { ...classicHeap([]), loaded: true };
    const { elb } = await startFlow({
      destinations: {
        heap: {
          code: {
            ...destinationHeap,
            env: { window: { heap }, document: mockScriptDocument() },
          },
          config: {
            loadScript: true,
            consent: { analytics: true },
            settings: { appId: 'APPID' },
          },
        },
      },
    });

    await elb('walker consent', { analytics: true });
    expect(heap.loaded).toBe(true);
    await elb('walker consent', { analytics: false });
    expect(heap.loaded).toBe(false);
    await elb('walker consent', { analytics: true });
    expect(heap.loaded).toBe(true);
  });

  it('reports a revocation Heap has no switch for', async () => {
    const { handler, at } = capture();
    const { elb } = await startFlow({
      logger: { handler },
      destinations: {
        heap: {
          code: {
            ...destinationHeap,
            env: {
              window: { heap: classicHeap([]) },
              document: mockScriptDocument(),
            },
          },
          config: {
            loadScript: true,
            consent: { analytics: true },
            settings: { appId: 'APPID' },
          },
        },
      },
    });

    await elb('walker consent', { analytics: true });
    await elb('walker consent', { analytics: false });

    const errors = at(Level.ERROR);
    expect(errors).toHaveLength(1);
    expect(errors[0]).toMatch(
      /^consent not applied: the destination on\(consent\) handler failed/,
    );
  });

  it('warns that heap.js 5 stays stopped on a grant after its stopTracking', async () => {
    const { handler, at } = capture();
    // heap.js 5 defines stopTracking, which sets loaded to false, and no startTracking.
    const heap: HeapSDK = {
      ...classicHeap([]),
      loaded: true,
      stopTracking: () => {
        heap.loaded = false;
      },
    };
    const { elb } = await startFlow({
      logger: { level: 'WARN', handler },
      destinations: {
        heap: {
          code: {
            ...destinationHeap,
            env: { window: { heap }, document: mockScriptDocument() },
          },
          config: {
            loadScript: true,
            consent: { analytics: true },
            settings: { appId: 'APPID' },
          },
        },
      },
    });

    await elb('walker consent', { analytics: true });
    await elb('walker consent', { analytics: false });
    await elb('walker consent', { analytics: true });

    expect(heap.loaded).toBe(false);
    expect(at(Level.WARN)).toEqual([
      "Heap's stopTracking holds until the page unloads: the grant applies from the next page",
    ]);
    expect(at(Level.ERROR)).toEqual([]);
  });

  it("accepts the page's Heap snippet before Heap loads", async () => {
    const snippet = heapSnippet();
    window.heap = snippet;
    const { elb } = await startFlow({
      destinations: {
        heap: {
          code: destinationHeap,
          config: { settings: { appId: 'APPID' } },
        },
      },
    });

    expect((await elb(getEvent('page view'))).ok).toBe(true);
    expect(snippet.slice()).toEqual([['track', 'page view', {}]]);
  });

  it.each<[string, string | undefined, boolean, Settings, string[], string[]]>([
    [
      'no loadScript',
      undefined,
      false,
      { appId: 'APPID', disableTextCapture: true, secureCookie: true },
      ['Heap disableTextCapture not applied without loadScript'],
      ['Heap secureCookie not applied without loadScript'],
    ],
    [
      "loadScript over the page's Heap snippet",
      'APPID',
      true,
      { appId: 'APPID' },
      ['Heap disableTextCapture not applied: Heap ran before this destination'],
      ['Heap already runs on this page: loadScript adds a second Heap SDK'],
    ],
    [
      'another Heap app on the page',
      'OTHER',
      true,
      { appId: 'APPID' },
      [],
      ['Heap app OTHER already runs on this page: app APPID is not loaded'],
    ],
  ])(
    'reports at init Heap settings that cannot apply, text capture as an ERROR: %s',
    async (_, pageApp, loadScript, settings, errors, warnings) => {
      if (pageApp) window.heap = heapSnippet(pageApp);
      const { handler, at } = capture();
      const { collector, elb } = await startFlow({
        logger: { level: 'WARN', handler },
        destinations: {
          heap: {
            code: {
              ...destinationHeap,
              env: {
                window: { heap: heapSnippet() },
                document: mockScriptDocument(),
              },
            },
            config: { loadScript, settings },
          },
        },
      });

      await elb(getEvent('page view'));

      expect(at(Level.ERROR)).toEqual(errors);
      expect(at(Level.WARN)).toEqual(warnings);
      expect(collector.status.failed).toBe(0);
      expect(collector.status.destinations.heap?.failed ?? 0).toBe(0);
    },
  );

  it('sends user properties only when they changed, and again after a reset', async () => {
    const heap = heapSnippet();
    const { handler, at } = capture();
    const { elb } = await startFlow({
      logger: { level: 'DEBUG', handler },
      destinations: {
        heap: {
          code: { ...destinationHeap, env: { window: { heap } } },
          config: {
            settings: {
              appId: 'APPID',
              userProperties: { map: { plan: 'data.plan' } },
            },
            mapping: {
              user: { logout: { silent: true, settings: { reset: true } } },
            },
          },
        },
      },
    });

    const pro = () => getEvent('product view', { data: { plan: 'pro' } });
    await elb(pro());
    await elb(pro());
    await elb(createEvent({ name: 'user logout', data: {} }));
    await elb(pro());

    expect(heap.filter(([name]) => name !== 'track')).toEqual([
      ['addUserProperties', { plan: 'pro' }],
      ['resetIdentity'],
      ['clearEventProperties'],
      ['addUserProperties', { plan: 'pro' }],
    ]);
    expect(
      at(Level.DEBUG).filter((message) => message.startsWith('Heap skipped')),
    ).toEqual(['Heap skipped addUserProperties: userProperties unchanged']);
  });

  it.each<
    [
      string,
      Partial<Settings>,
      Rule | undefined,
      WalkerOS.Properties,
      unknown[],
      string | undefined,
    ]
  >([
    [
      'identify 42',
      { identify: { value: 42 } },
      undefined,
      {},
      ['identify', 42],
      'Heap identify is no string',
    ],
    [
      'a list in track data',
      {},
      { data: { map: { tags: 'data.tags' } } },
      { tags: ['a', 'b'] },
      ['track', 'page view', { tags: ['a', 'b'] }],
      undefined,
    ],
    [
      'an object in track data',
      {},
      { data: { map: { nested: 'data.nested' } } },
      { nested: { a: 1 } },
      ['track', 'page view', { nested: { a: 1 } }],
      'Heap property nested is no string, number, boolean or list',
    ],
    [
      'a list as user property',
      { userProperties: { map: { tags: 'data.tags' } } },
      undefined,
      { tags: ['a'] },
      ['addUserProperties', { tags: ['a'] }],
      'Heap user property tags is no string, number or boolean',
    ],
  ])(
    'sends Heap values as mapped and reports what Heap cannot take: %s',
    async (_, settings, rule, data, call, warning) => {
      const heap = heapSnippet();
      const { handler, at } = capture();
      const { elb } = await startFlow({
        logger: { level: 'WARN', handler },
        destinations: {
          heap: {
            code: { ...destinationHeap, env: { window: { heap } } },
            config: {
              settings: { appId: 'APPID', ...settings },
              ...(rule && { mapping: { page: { view: rule } } }),
            },
          },
        },
      });

      const result = await elb(getEvent('page view', { data }));

      expect(result.ok).toBe(true);
      expect(heap).toContainEqual(call);
      const warnings = at(Level.WARN);
      if (!warning) expect(warnings).toEqual([]);
      else {
        expect(warnings).toHaveLength(1);
        expect(warnings[0].startsWith(warning)).toBe(true);
      }
    },
  );

  it.each<[string, Partial<Settings>, Rule]>([
    ['userProperties', { userProperties: 'data.plan' }, {}],
    ['eventProperties', {}, { settings: { eventProperties: 'data.plan' } }],
  ])(
    'reports %s that resolve to no object as not sent',
    async (key, settings, rule) => {
      const heap = heapSnippet();
      const { handler, at } = capture();
      const { elb } = await startFlow({
        logger: { handler },
        destinations: {
          heap: {
            code: { ...destinationHeap, env: { window: { heap } } },
            config: {
              settings: { appId: 'APPID', ...settings },
              mapping: { page: { view: rule } },
            },
          },
        },
      });

      const result = await elb(
        getEvent('page view', { data: { plan: 'pro' } }),
      );

      expect(result.ok).toBe(true);
      expect(heap.slice()).toEqual([['track', 'page view', {}]]);
      expect(at(Level.ERROR)).toEqual([
        `Heap ${key} is not an object and is not sent`,
      ]);
    },
  );
});

describe('heap identity', () => {
  const granted = getEvent('page view', { consent: { marketing: true } });
  const withdrawn = getEvent('page view', { consent: {} });
  const login = getEvent('user login', { consent: { marketing: true } });
  const logout = createEvent({ name: 'user logout', user: {} });
  const identify = { key: 'user.id', consent: { marketing: true } };

  it.each<
    [string, Partial<Settings>, Rules, WalkerOS.Event[], Array<unknown[]>]
  >([
    [
      'releases an id settings.identify set, once, when it stops resolving',
      { identify },
      {},
      [granted, withdrawn, withdrawn, granted],
      [
        ['identify', 'us3r'],
        ['track', 'page view', {}],
        ['resetIdentity'],
        ['track', 'page view', {}],
        ['track', 'page view', {}],
        ['identify', 'us3r'],
        ['track', 'page view', {}],
      ],
    ],
    [
      'sends the user properties again after the release',
      { identify, userProperties: { map: { plan: { value: 'pro' } } } },
      {},
      [granted, withdrawn, withdrawn],
      [
        ['identify', 'us3r'],
        ['addUserProperties', { plan: 'pro' }],
        ['track', 'page view', {}],
        ['resetIdentity'],
        ['addUserProperties', { plan: 'pro' }],
        ['track', 'page view', {}],
        ['track', 'page view', {}],
      ],
    ],
    [
      'releases nothing when no id was set',
      { identify },
      {},
      [withdrawn],
      [['track', 'page view', {}]],
    ],
    [
      'keeps the id of a login rule on events without that rule',
      { identify: 'user.none' },
      { user: { login: { settings: { identify } } } },
      [login, withdrawn],
      [
        ['identify', 'us3r'],
        ['track', 'user login', {}],
        ['track', 'page view', {}],
      ],
    ],
    [
      'releases once on an event with a reset rule',
      { identify },
      { user: { logout: { silent: true, settings: { reset: true } } } },
      [granted, logout, withdrawn],
      [
        ['identify', 'us3r'],
        ['track', 'page view', {}],
        ['resetIdentity'],
        ['clearEventProperties'],
        ['track', 'page view', {}],
      ],
    ],
  ])('%s', async (_, settings, mapping, events, expected) => {
    const heap = heapSnippet();
    const { elb } = await startFlow({
      destinations: {
        heap: {
          code: { ...destinationHeap, env: { window: { heap } } },
          config: { settings: { appId: 'APPID', ...settings }, mapping },
        },
      },
    });

    for (const event of events) await elb(event);

    expect(heap.slice()).toEqual(expected);
  });
});
