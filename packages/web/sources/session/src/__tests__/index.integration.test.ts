import { startFlow } from '@walkeros/collector';
import type { Collector, Source, Transformer, WalkerOS } from '@walkeros/core';
import { sourceSession } from '../index';
import type { Settings } from '../types';

// Back web-core storage with an in-memory map so the session source's
// storageRead/storageWrite genuinely persist between consent grants. This is
// what makes the granted-then-granted-again idempotency real: the first grant
// writes a session, the second reads it back and sees isStart=false.
jest.mock('@walkeros/web-core', () => {
  const store = new Map<string, string>();
  return {
    ...jest.requireActual('@walkeros/web-core'),
    storageRead: jest.fn((key: string) => store.get(key)),
    storageWrite: jest.fn((key: string, value: string) => {
      store.set(key, value);
    }),
    storageDelete: jest.fn((key: string) => {
      store.delete(key);
    }),
    __store: store,
  };
});

const webCore = jest.requireMock('@walkeros/web-core') as {
  __store: Map<string, string>;
};

/**
 * Count how many `session start` events reached the capture destination.
 */
function sessionStartCount(events: WalkerOS.Event[]): number {
  return events.filter((event) => event.name === 'session start').length;
}

/**
 * Wire the REAL session source into a REAL collector with a capture
 * destination. The destination has no `config.consent`, so it receives every
 * pushed event; the assertions count `session start` receipts directly.
 *
 * `run` controls whether the collector is allowed before consent is granted.
 */
async function startSessionFlow(options: {
  run: boolean;
  captured: WalkerOS.Event[];
  settings?: Settings;
}): Promise<Collector.Instance> {
  const { collector } = await startFlow({
    run: options.run,
    sources: {
      session: {
        code: sourceSession,
        config: {
          settings: {
            consent: 'marketing',
            // Same-domain referrer + no marketing params: the window-only
            // (consent-denied) path detects NO session start. The storage path
            // (chosen on grant) starts a session on first visit because the
            // backing store is empty, then persists it for idempotency.
            url: 'https://example.com/',
            referrer: 'https://example.com/',
            ...options.settings,
          },
        },
      },
    },
    destinations: {
      capture: {
        code: {
          type: 'capture',
          config: {},
          push: (event: WalkerOS.Event): void => {
            options.captured.push(event);
          },
        },
      },
    },
  });

  return collector;
}

describe('Session Source: collector-enforced exactly-once (I12)', () => {
  beforeEach(() => {
    webCore.__store.clear();

    // jsdom: a fresh navigate entry so sessionWindow treats this as a visit.
    Object.defineProperty(window, 'performance', {
      value: {
        getEntriesByType: jest.fn().mockReturnValue([{ type: 'navigate' }]),
      },
      writable: true,
      configurable: true,
    });
  });

  test('consent granted before run: exactly one session start after run', async () => {
    const captured: WalkerOS.Event[] = [];

    // Pre-run: collector is not allowed yet, so the consent grant is deferred.
    const collector = await startSessionFlow({ run: false, captured });

    await collector.command('consent', { marketing: true });

    // Nothing delivered while !allowed.
    expect(sessionStartCount(captured)).toBe(0);

    // Run: the owed consent rule is re-delivered exactly once.
    await collector.command('run');

    expect(sessionStartCount(captured)).toBe(1);
  });

  test('denied then granted: exactly one session start on the grant', async () => {
    const captured: WalkerOS.Event[] = [];

    // Post-run (allowed). A denied grant must not start a session.
    const collector = await startSessionFlow({ run: true, captured });

    await collector.command('consent', { marketing: false });
    expect(sessionStartCount(captured)).toBe(0);

    // The grant flips the single registered rule once.
    await collector.command('consent', { marketing: true });
    expect(sessionStartCount(captured)).toBe(1);
  });

  test('granted then granted again (same value): exactly one session start total', async () => {
    const captured: WalkerOS.Event[] = [];

    const collector = await startSessionFlow({ run: true, captured });

    // First grant: storage is empty, so the session starts (isStart=true).
    await collector.command('consent', { marketing: true });
    expect(sessionStartCount(captured)).toBe(1);

    // Second identical grant bumps stateVersion again, so the rule is
    // delivered a second time, but storage idempotency makes the callback see
    // isStart=false (the session was written on the first grant). No second
    // `session start`.
    await collector.command('consent', { marketing: true });
    expect(sessionStartCount(captured)).toBe(1);
  });
});

describe('Session Source: consent withdrawal', () => {
  beforeEach(() => {
    webCore.__store.clear();

    Object.defineProperty(window, 'performance', {
      value: {
        getEntriesByType: jest.fn().mockReturnValue([{ type: 'navigate' }]),
      },
      writable: true,
      configurable: true,
    });
  });

  test('removes the IDs from the next event and from storage', async () => {
    const captured: WalkerOS.Event[] = [];
    const collector = await startSessionFlow({
      run: true,
      captured,
      // A landing that starts a session in both modes
      settings: { referrer: 'https://search.example/' },
    });

    await collector.command('consent', { marketing: true });
    await collector.push({ name: 'page view' });
    collector.command('consent', { marketing: false }); // Not awaited, as on a page
    await collector.push({ name: 'product view' });

    const users = Object.fromEntries(captured.map((e) => [e.name, e.user]));
    expect(users['page view']?.session).toEqual(expect.any(String));
    expect(users['page view']?.device).toEqual(expect.any(String));
    expect(users['product view']?.session).toBeUndefined();
    expect(users['product view']?.device).toBeUndefined();
    expect([...webCore.__store.keys()]).toEqual([]);
    expect(sessionStartCount(captured)).toBe(1); // A withdrawal is no new visit
  });

  test('keeps the IDs while another accepted key is still granted', async () => {
    const collector = await startSessionFlow({
      run: true,
      captured: [],
      settings: { consent: ['analytics', 'marketing'] },
    });

    await collector.command('consent', { analytics: true, marketing: true });
    const { device } = collector.user;
    await collector.command('consent', { analytics: false });

    expect(device).toEqual(expect.any(String));
    expect(collector.user.device).toBe(device);
    expect(webCore.__store.get('elbDeviceId')).toBe(device);
  });

  test('a default no before the stored yes keeps the device ID', async () => {
    const first = await startSessionFlow({ run: true, captured: [] });
    await first.command('consent', { marketing: true });

    const next = await startSessionFlow({ run: true, captured: [] });
    await next.command('consent', { marketing: false });
    await next.command('consent', { marketing: true });

    expect(first.user.device).toEqual(expect.any(String));
    expect(next.user.device).toBe(first.user.device);
  });

  test('a new grant after a withdrawal starts a new device ID', async () => {
    const collector = await startSessionFlow({ run: true, captured: [] });

    await collector.command('consent', { marketing: true });
    const { device } = collector.user;
    await collector.command('consent', { marketing: false });
    await collector.command('consent', { marketing: true });

    expect(collector.user.device).toEqual(expect.any(String));
    expect(collector.user.device).not.toBe(device);
  });

  test('cb: false deletes the stored IDs and leaves the user alone', async () => {
    const collector = await startSessionFlow({
      run: true,
      captured: [],
      settings: { cb: false },
    });

    await collector.command('consent', { marketing: true });
    expect(webCore.__store.size).toBe(2);
    await collector.command('user', { device: 'own' });
    await collector.command('consent', { marketing: false });

    expect(webCore.__store.size).toBe(0);
    expect(collector.user.device).toBe('own');
  });
});

describe('Session Source: ungated path respects run', () => {
  beforeEach(() => {
    webCore.__store.clear();

    // jsdom: a fresh navigate entry so the storage path treats this as a visit.
    Object.defineProperty(window, 'performance', {
      value: {
        getEntriesByType: jest.fn().mockReturnValue([{ type: 'navigate' }]),
      },
      writable: true,
      configurable: true,
    });
  });

  // No `consent` setting: the source has no consent rule to replay at the run
  // barrier, so the emit waits for the run lifecycle instead. That deferral is
  // about ordering: a `session start` pushed during init() (while !allowed)
  // would be held in the collector's pre-run buffer and replayed at run, not
  // lost, but it would land ahead of what the run lifecycle itself emits.
  async function startUngatedFlow(options: {
    run: boolean;
    captured: WalkerOS.Event[];
  }): Promise<Collector.Instance> {
    const { collector } = await startFlow({
      run: options.run,
      sources: {
        session: {
          code: sourceSession,
          config: { settings: { storage: true } },
        },
      },
      destinations: {
        capture: {
          code: {
            type: 'capture',
            config: {},
            push: (event: WalkerOS.Event): void => {
              options.captured.push(event);
            },
          },
        },
      },
    });

    return collector;
  }

  test('run:false — session start is delivered at run, not dropped pre-run', async () => {
    const captured: WalkerOS.Event[] = [];
    const collector = await startUngatedFlow({ run: false, captured });

    // Pre-run: collector is not allowed yet, so nothing is delivered.
    expect(sessionStartCount(captured)).toBe(0);

    await collector.command('run');

    // The ungated emit lands in the now-allowed pipeline exactly once.
    expect(sessionStartCount(captured)).toBe(1);
  });

  test('run:true — session start is delivered exactly once at startup run', async () => {
    const captured: WalkerOS.Event[] = [];
    await startUngatedFlow({ run: true, captured });

    expect(sessionStartCount(captured)).toBe(1);
  });

  test('a next chain on the session source runs for session start', async () => {
    const seen: string[] = [];
    const captured: WalkerOS.Event[] = [];

    const { collector } = await startFlow({
      sources: {
        session: {
          code: sourceSession,
          config: { settings: { storage: true } },
          next: 'tap',
        },
      },
      transformers: {
        tap: {
          code: async (context): Promise<Transformer.Instance> => ({
            type: 'tap',
            config: context.config,
            push: async (event) => {
              seen.push(event.name ?? '');
              return { event };
            },
          }),
        },
      },
      destinations: {
        capture: {
          code: {
            type: 'capture',
            config: {},
            push: (event: WalkerOS.Event): void => {
              captured.push(event);
            },
          },
        },
      },
    });

    // The run-lifecycle emit is fire-and-forget, and the source pipeline adds
    // await hops (before/next chain) between it and the destination, so settle
    // microtasks before asserting delivery. Fake timers are global here, so
    // this must stay microtask-only.
    for (let i = 0; i < 50; i++) await Promise.resolve();

    // The EVENT travelled the source pipeline...
    expect(seen).toContain('session start');
    expect(sessionStartCount(captured)).toBe(1);
    // ...while identity still arrives via the command exit, untouched.
    expect(collector.user.session).toBeDefined();
  });

  test('a next chain on a consent-gated session source runs for session start', async () => {
    const seen: string[] = [];
    const captured: WalkerOS.Event[] = [];

    const { collector } = await startFlow({
      consent: { functional: true },
      sources: {
        session: {
          code: sourceSession,
          config: { settings: { storage: true, consent: 'functional' } },
          next: 'tap',
        },
      },
      transformers: {
        tap: {
          code: async (context): Promise<Transformer.Instance> => ({
            type: 'tap',
            config: context.config,
            push: async (event) => {
              seen.push(event.name ?? '');
              return { event };
            },
          }),
        },
      },
      destinations: {
        capture: {
          code: {
            type: 'capture',
            config: {},
            push: (event: WalkerOS.Event): void => {
              captured.push(event);
            },
          },
        },
      },
    });

    for (let i = 0; i < 50; i++) await Promise.resolve();

    // The consent rule emits through the source's own pipeline too.
    expect(seen).toContain('session start');
    expect(sessionStartCount(captured)).toBe(1);
    expect(collector.user.session).toBeDefined();
  });
});

describe('Session Source: one detection per page load', () => {
  // A single-page app calls `walker run` on every route change. The landing
  // condition (navigation type, referrer, marketing parameters) belongs to the
  // page load, so later runs must not detect a new session from it again.
  const EXTERNAL = {
    url: 'https://shop.example/',
    referrer: 'https://search.example/',
  };

  interface Capture {
    events: WalkerOS.Event[];
    onTypes: string[];
  }

  const settle = async (): Promise<void> => {
    // Microtask-only: fake timers are global in this package.
    for (let i = 0; i < 50; i++) await Promise.resolve();
  };

  async function startSpaFlow(
    settings: Settings,
    options: { run?: boolean; pageview?: boolean } = {},
  ): Promise<{ collector: Collector.Instance; capture: Capture }> {
    const capture: Capture = { events: [], onTypes: [] };

    // Stands in for the browser source as walker.js wires it: it waits for
    // the session command (`require: ['session']`) and fires a page view on
    // every run.
    const pageviewSource: Source.Init = async (context) => ({
      type: 'pageview',
      config: context.config,
      push: context.env.elb,
      on: (type) => {
        if (type === 'run') context.env.push({ name: 'page view' });
      },
    });

    const { collector } = await startFlow({
      run: options.run ?? true,
      sources: {
        session: { code: sourceSession, config: { settings } },
        ...(options.pageview
          ? {
              pageview: {
                code: pageviewSource,
                config: { require: ['session'] },
              },
            }
          : {}),
      },
      destinations: {
        capture: {
          code: {
            type: 'capture',
            config: {},
            init: () => {},
            push: (event: WalkerOS.Event): void => {
              capture.events.push(event);
            },
            on: (type) => {
              capture.onTypes.push(type);
            },
          },
        },
      },
    });

    await settle();
    return { collector, capture };
  }

  async function runTimes(
    collector: Collector.Instance,
    times: number,
  ): Promise<void> {
    for (let i = 0; i < times; i++) await collector.command('run');
    await settle();
  }

  function storedSession(): Collector.SessionData {
    return JSON.parse(webCore.__store.get('elbSessionId') ?? '{}');
  }

  beforeEach(() => {
    webCore.__store.clear();
    window.history.replaceState({}, '', '/');
    Object.defineProperty(document, 'referrer', {
      value: '',
      configurable: true,
    });

    Object.defineProperty(window, 'performance', {
      value: {
        getEntriesByType: jest.fn().mockReturnValue([{ type: 'navigate' }]),
      },
      writable: true,
      configurable: true,
    });
  });

  test.each<[string, Settings, number]>([
    ['external referrer', EXTERNAL, 1],
    ['direct landing (empty referrer)', { url: EXTERNAL.url, referrer: '' }, 1],
    [
      'internal referrer',
      { url: EXTERNAL.url, referrer: 'https://shop.example/cart' },
      0,
    ],
  ])('window, %s, three runs', async (_, settings, count) => {
    const { collector, capture } = await startSpaFlow(settings);

    await runTimes(collector, 2);

    expect(sessionStartCount(capture.events)).toBe(count);
  });

  test('window, UTM landing then a route without parameters: 1 session start', async () => {
    window.history.replaceState({}, '', '/?utm_source=newsletter');
    const { collector, capture } = await startSpaFlow({});

    window.history.replaceState({}, '', '/products');
    await runTimes(collector, 2);

    expect(sessionStartCount(capture.events)).toBe(1);
  });

  test.each(['reload', 'back_forward'])(
    'window, %s navigation: no session start',
    async (type) => {
      window.performance.getEntriesByType = jest
        .fn()
        .mockReturnValue([{ type }]);
      const { collector, capture } = await startSpaFlow(EXTERNAL);

      await runTimes(collector, 2);

      expect(sessionStartCount(capture.events)).toBe(0);
    },
  );

  test('two collectors on one page: one session start each', async () => {
    const first = await startSpaFlow(EXTERNAL);
    const second = await startSpaFlow(EXTERNAL);

    await runTimes(first.collector, 2);
    await runTimes(second.collector, 2);

    expect(sessionStartCount(first.capture.events)).toBe(1);
    expect(sessionStartCount(second.capture.events)).toBe(1);
  });

  test('run:false: the session start arrives at the first run, once', async () => {
    const { collector, capture } = await startSpaFlow(EXTERNAL, {
      run: false,
    });
    expect(sessionStartCount(capture.events)).toBe(0);

    await runTimes(collector, 1);
    expect(sessionStartCount(capture.events)).toBe(1);

    await runTimes(collector, 1);
    expect(sessionStartCount(capture.events)).toBe(1);
  });

  test('every run still sends the session command, the first one included', async () => {
    const { collector, capture } = await startSpaFlow(EXTERNAL);
    expect(capture.onTypes.filter((type) => type === 'session')).toHaveLength(
      1,
    );

    await runTimes(collector, 2);

    expect(capture.onTypes.filter((type) => type === 'session')).toHaveLength(
      3,
    );
  });

  test('storage, URL keeps its UTMs across runs: 1 session start, runs counted', async () => {
    const { collector, capture } = await startSpaFlow({
      storage: true,
      url: 'https://shop.example/?utm_source=newsletter',
    });
    const first = storedSession();

    await runTimes(collector, 2);

    expect(sessionStartCount(capture.events)).toBe(1);
    expect(storedSession()).toMatchObject({ id: first.id, runs: 3 });
  });

  test('storage, session expired between runs: a new session start', async () => {
    const { collector, capture } = await startSpaFlow({
      storage: true,
      url: 'https://shop.example/?utm_source=newsletter',
    });
    const first = storedSession();

    jest.setSystemTime(Date.now() + 31 * 60000);
    await runTimes(collector, 1);

    expect(sessionStartCount(capture.events)).toBe(2);
    expect(storedSession().id).not.toBe(first.id);
    expect(collector.user.session).toBe(storedSession().id);
  });

  test.each<[string, boolean[], number]>([
    ['denied twice', [false, false], 1],
    ['granted twice', [true, true], 1],
    ['denied then granted', [false, true], 2],
  ])('consent-gated, UTM landing, %s', async (_, grants, count) => {
    const { collector, capture } = await startSpaFlow({
      url: 'https://shop.example/?utm_source=newsletter',
      referrer: EXTERNAL.referrer,
      consent: 'marketing',
    });

    for (const marketing of grants)
      await collector.command('consent', { marketing });
    await settle();

    expect(sessionStartCount(capture.events)).toBe(count);
  });

  test('consent-gated, denied then granted: the storage start keeps its UTMs', async () => {
    const { collector, capture } = await startSpaFlow({
      url: 'https://shop.example/?utm_source=newsletter',
      consent: 'marketing',
    });

    await collector.command('consent', { marketing: false });
    await collector.command('consent', { marketing: true });
    await settle();

    const starts = capture.events.filter(
      (event) => event.name === 'session start',
    );
    expect(starts[1].data).toMatchObject({
      storage: true,
      marketing: true,
      source: 'newsletter',
    });
  });

  test('session start carries the session source and the page context', async () => {
    window.history.replaceState({}, '', '/?utm_source=newsletter');
    Object.defineProperty(document, 'referrer', {
      value: 'https://search.example/',
      configurable: true,
    });

    const { capture } = await startSpaFlow({});

    const [start] = capture.events.filter(
      (event) => event.name === 'session start',
    );
    // The collector adds its run stamps; the rest is the source's own.
    const { count, release, trace, ...stamped } = start.source;
    expect(stamped).toEqual({
      type: 'session',
      platform: 'web',
      url: 'https://example.com/?utm_source=newsletter',
      referrer: 'https://search.example/',
    });
    expect([count, Object.keys(release ?? {}), typeof trace]).toEqual([
      1,
      ['web'],
      'string',
    ]);
  });

  test('a configured domains list is not mutated by runs', async () => {
    const domains = ['a.example'];
    const { collector } = await startSpaFlow({ ...EXTERNAL, domains });

    await runTimes(collector, 2);

    expect(domains).toEqual(['a.example']);
  });

  test('require session: the first run orders session start before page view, later runs only add page views', async () => {
    const { collector, capture } = await startSpaFlow(EXTERNAL, {
      pageview: true,
    });

    await runTimes(collector, 2);

    expect(capture.events.map((event) => event.name)).toEqual([
      'session start',
      'page view',
      'page view',
      'page view',
    ]);
  });
});
