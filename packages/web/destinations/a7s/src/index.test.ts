import type { WalkerOS } from '@walkeros/core';
import type { DestinationA7s } from '.';
import { destinationA7s } from '.';
import { startFlow } from '@walkeros/collector';
import { createIngest, createLogger, getEvent } from '@walkeros/core';
import { mockScriptDocument } from '@walkeros/web-core/dev';
import { examples } from './dev';

describe('destination a7s', () => {
  let elb: WalkerOS.Elb;
  let destination: DestinationA7s.Destination;

  const event = getEvent();
  const defaultScript = 'https://a7s.ai/js/a7s-privacy.js';

  beforeEach(async () => {
    destination = { ...destinationA7s };
    jest.clearAllMocks();
    document.head.innerHTML = '';
    ({ elb } = await startFlow({ logger: { handler: () => {} } }));
  });

  test('init installs the queue stub when window.a7s is absent', async () => {
    const initEnv: DestinationA7s.Env = {
      window: {},
      document: mockScriptDocument(),
    };
    expect(initEnv.window.a7s).not.toBeDefined();

    await elb('walker destination', {
      code: { ...destination, env: initEnv },
      config: {},
    });

    await elb(event);
    expect(initEnv.window.a7s).toBeDefined();
    expect(initEnv.window.a7s?.q).toHaveLength(1);
    expect(Array.from(initEnv.window.a7s?.q?.[0] ?? [])).toEqual([
      'entity action',
    ]);
  });

  test('init reuses an existing window.a7s function', async () => {
    const existing = jest.fn();
    const initEnv: DestinationA7s.Env = {
      window: { a7s: existing },
      document: mockScriptDocument(),
    };

    await elb('walker destination', {
      code: { ...destination, env: initEnv },
      config: {},
    });

    await elb(getEvent('page view'));
    expect(initEnv.window.a7s).toBe(existing);
    expect(existing).toHaveBeenCalledWith('pageview');
  });

  test('init with loadScript injects default privacy script and attributes', async () => {
    const siteKey = 'site_walkeros123';
    const a7sMock = jest.fn();
    const page = mockScriptDocument();

    await elb('walker destination', {
      code: {
        ...destination,
        env: { window: { a7s: a7sMock }, document: page },
      },
      config: { loadScript: true, settings: { siteKey } },
    });

    await elb(event);

    const [injected] = page.querySelectorAll('script');
    expect(injected?.src).toBe(defaultScript);
    expect(injected?.getAttribute('data-site')).toBe(siteKey);
    expect(injected?.getAttribute('data-url-privacy')).toBe('standard');
    expect(injected?.getAttribute('referrerpolicy')).toBe('no-referrer');
    expect(injected?.getAttribute('data-cookieless')).toBeNull();
    expect(injected?.getAttribute('data-debug')).toBeNull();
  });

  test('init with loadScript injects all optional attributes when configured', async () => {
    const a7sMock = jest.fn();
    const page = mockScriptDocument();

    await elb('walker destination', {
      code: {
        ...destination,
        env: { window: { a7s: a7sMock }, document: page },
      },
      config: {
        loadScript: true,
        settings: {
          siteKey: 'site_full',
          scriptUrl: '/js/a7s-privacy.js',
          urlPrivacy: 'strict',
          api: '/api/event',
          cookieless: true,
          referrer: 'none',
          utmAllowlist: 'utm_source,utm_campaign',
          maskPaths: '/orders/:id,/users/:name',
          beforeSend: 'filterA7s',
          debug: true,
        },
      },
    });

    await elb(event);

    const [injected] = page.querySelectorAll('script');
    expect(injected?.getAttribute('src')).toBe('/js/a7s-privacy.js');
    expect(injected?.getAttribute('data-site')).toBe('site_full');
    expect(injected?.getAttribute('data-url-privacy')).toBe('strict');
    expect(injected?.getAttribute('referrerpolicy')).toBe('no-referrer');
    expect(injected?.getAttribute('data-api')).toBe('/api/event');
    expect(injected?.getAttribute('data-cookieless')).toBe('');
    expect(injected?.getAttribute('data-referrer')).toBe('none');
    expect(injected?.getAttribute('data-utm-allowlist')).toBe(
      'utm_source,utm_campaign',
    );
    expect(injected?.getAttribute('data-mask-paths')).toBe(
      '/orders/:id,/users/:name',
    );
    expect(injected?.getAttribute('data-before-send')).toBe('filterA7s');
    expect(injected?.getAttribute('data-debug')).toBe('');
  });

  test('init preserves empty utmAllowlist and omits data-url-privacy for non-privacy scriptUrl', async () => {
    const a7sMock = jest.fn();
    const page = mockScriptDocument();

    await elb('walker destination', {
      code: {
        ...destination,
        env: { window: { a7s: a7sMock }, document: page },
      },
      config: {
        loadScript: true,
        settings: {
          siteKey: 'site_standard',
          scriptUrl: 'https://a7s.ai/js/a7s.js',
          utmAllowlist: '',
          cookieless: false,
          debug: false,
        },
      },
    });

    await elb(event);

    const [injected] = page.querySelectorAll('script');
    expect(injected?.src).toBe('https://a7s.ai/js/a7s.js');
    expect(injected?.getAttribute('data-url-privacy')).toBeNull();
    expect(injected?.getAttribute('data-utm-allowlist')).toBe('');
    expect(injected?.getAttribute('data-cookieless')).toBeNull();
    expect(injected?.getAttribute('data-debug')).toBeNull();
  });

  test('init without loadScript injects no script', async () => {
    const a7sMock = jest.fn();

    await elb('walker destination', {
      code: { ...destination, env: { window: { a7s: a7sMock } } },
      config: { loadScript: false },
    });

    await elb(getEvent('page view'));
    expect(document.querySelector('script[data-walkeros-vendor]')).toBeNull();
    expect(a7sMock).toHaveBeenCalledWith('pageview');
  });

  test('init with loadScript and no siteKey throws a config error naming siteKey', async () => {
    const { collector } = await startFlow();
    await expect(
      Promise.resolve().then(() =>
        destination.init?.({
          id: 'a7s',
          config: { loadScript: true, settings: {} },
          env: examples.env.push,
          logger: createLogger(),
          collector,
        }),
      ),
    ).rejects.toMatchObject({
      code: 'config',
      message: 'A7s Analytics with loadScript needs settings siteKey',
    });
  });

  // A page runs one A7s script, which reads its attributes once
  describe('one A7s Analytics setup per page', () => {
    const flow = (
      page: DestinationA7s.Env,
      ...setups: DestinationA7s.Settings[]
    ) =>
      startFlow({
        destinations: Object.fromEntries(
          setups.map((settings, i) => [
            `a7s${i}`,
            {
              code: { ...destinationA7s, env: page },
              config: { loadScript: true, settings },
            },
          ]),
        ),
      });
    const page = (document = mockScriptDocument()): DestinationA7s.Env => ({
      window: { a7s: jest.fn() },
      document,
    });

    test('a second destination for another site fails init with a config error naming both', async () => {
      const env = page();
      const { elb } = await flow(
        env,
        { siteKey: 'site_first' },
        { siteKey: 'site_second' },
      );

      const result = await elb(event);

      expect(Object.keys(result.done ?? {})).toEqual(['a7s0']);
      expect(result.failed?.a7s1?.reason).toMatchObject({
        code: 'config',
        message:
          'a7s already runs on this page for site_first, not site_second',
      });
      expect(env.window.a7s).toHaveBeenCalledTimes(1);
    });

    test.each<[string, DestinationA7s.Settings, DestinationA7s.Settings]>([
      [
        'a second destination for the same site with another script option',
        { siteKey: 'site_same' },
        { siteKey: 'site_same', cookieless: true },
      ],
      [
        'the option set only on the first destination',
        { siteKey: 'site_same', cookieless: true },
        { siteKey: 'site_same' },
      ],
      [
        'another scriptUrl for the same site',
        { siteKey: 'site_same' },
        { siteKey: 'site_same', scriptUrl: '/js/a7s-privacy.js' },
      ],
      [
        'another scriptUrl for another site',
        { siteKey: 'site_first' },
        { siteKey: 'site_second', scriptUrl: '/js/a7s-privacy.js' },
      ],
    ])('%s fails init with config', async (_, first, second) => {
      const doc = mockScriptDocument();
      const { elb } = await flow(page(doc), first, second);

      const result = await elb(event);

      expect(Object.keys(result.done ?? {})).toEqual(['a7s0']);
      expect(result.failed?.a7s1?.reason).toMatchObject({ code: 'config' });
      expect(doc.querySelectorAll('script')).toHaveLength(1);
    });

    test('a second destination with the same site and options reuses the one script', async () => {
      const doc = mockScriptDocument();
      const { elb } = await flow(
        page(doc),
        { siteKey: 'site_same' },
        { siteKey: 'site_same' },
      );

      const result = await elb(event);

      expect(Object.keys(result.done ?? {}).sort()).toEqual(['a7s0', 'a7s1']);
      expect(doc.querySelectorAll('script')).toHaveLength(1);
    });
  });

  describe('push event handling', () => {
    test('page view sends a7s("pageview") with a single argument', async () => {
      const a7sMock = jest.fn();
      await elb('walker destination', {
        code: { ...destination, env: { window: { a7s: a7sMock } } },
        config: {},
      });

      await elb(getEvent('page view'));
      expect(a7sMock).toHaveBeenCalledTimes(1);
      expect(a7sMock.mock.calls[0]).toEqual(['pageview']);
    });

    test('custom rule name overrides page view mapping', async () => {
      const a7sMock = jest.fn();
      await elb('walker destination', {
        code: { ...destination, env: { window: { a7s: a7sMock } } },
        config: { mapping: { page: { view: { name: 'docs_landing' } } } },
      });

      await elb(getEvent('page view'));
      expect(a7sMock).toHaveBeenCalledTimes(1);
      expect(a7sMock.mock.calls[0]).toEqual(['docs_landing']);
    });

    test('an event without mapped data sends only its name', async () => {
      const a7sMock = jest.fn();
      await elb('walker destination', {
        code: { ...destination, env: { window: { a7s: a7sMock } } },
        config: {},
      });

      await elb({ name: 'cta click', data: { plan: 'pro' } });
      expect(a7sMock.mock.calls).toEqual([['cta click']]);
    });

    test.each([
      ['custom event', 'cta_click', { plan: 'pro', nested: { kept: true } }],
      ['revenue', 'revenue', { amount: 19.99, currency: 'eur' }],
      ['revenue without currency', 'revenue', { amount: 19.99 }],
    ])('%s sends the mapped data as configured', async (_label, name, data) => {
      const a7sMock = jest.fn();
      await elb('walker destination', {
        code: { ...destination, env: { window: { a7s: a7sMock } } },
        config: {
          mapping: { cta: { click: { name, data: 'data' } } },
        },
      });

      await elb({ name: 'cta click', data });
      expect(a7sMock.mock.calls).toEqual([[name, data]]);
    });

    test('silent rule sends nothing', async () => {
      const a7sMock = jest.fn();
      await elb('walker destination', {
        code: { ...destination, env: { window: { a7s: a7sMock } } },
        config: { mapping: { page: { view: { silent: true } } } },
      });

      const result = await elb(getEvent('page view'));
      expect(result.ok).toBe(true);
      expect(a7sMock).not.toHaveBeenCalled();
    });

    test('push fails with vendor-not-ready when window.a7s is missing', async () => {
      const { collector } = await startFlow();
      const emptyEnv: DestinationA7s.Env = {
        window: {},
        document: mockScriptDocument(),
      };

      await expect(
        destination.push(getEvent('page view'), {
          id: 'a7s',
          config: {},
          env: emptyEnv,
          logger: createLogger(),
          collector,
          ingest: createIngest('test'),
        }),
      ).rejects.toMatchObject({ code: 'vendor-not-ready' });
    });
  });
});
