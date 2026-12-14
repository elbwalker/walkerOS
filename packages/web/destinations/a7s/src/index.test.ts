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

    await elb('walker destination', {
      code: { ...destination, env: { window: { a7s: a7sMock } } },
      config: { loadScript: true, settings: { siteKey } },
    });

    await elb(event);

    const injected = document.querySelector<HTMLScriptElement>(
      'script[data-walkeros-vendor]',
    );
    expect(injected?.src).toBe(defaultScript);
    expect(injected?.getAttribute('data-site')).toBe(siteKey);
    expect(injected?.getAttribute('data-url-privacy')).toBe('standard');
    expect(injected?.getAttribute('referrerpolicy')).toBe('no-referrer');
    expect(injected?.hasAttribute('data-cookieless')).toBe(false);
    expect(injected?.hasAttribute('data-debug')).toBe(false);
  });

  test('init with loadScript injects all optional attributes when configured', async () => {
    const a7sMock = jest.fn();

    await elb('walker destination', {
      code: { ...destination, env: { window: { a7s: a7sMock } } },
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

    const injected = document.querySelector<HTMLScriptElement>(
      'script[data-walkeros-vendor]',
    );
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

    await elb('walker destination', {
      code: { ...destination, env: { window: { a7s: a7sMock } } },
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

    const injected = document.querySelector<HTMLScriptElement>(
      'script[data-walkeros-vendor]',
    );
    expect(injected?.src).toBe('https://a7s.ai/js/a7s.js');
    expect(injected?.hasAttribute('data-url-privacy')).toBe(false);
    expect(injected?.getAttribute('data-utm-allowlist')).toBe('');
    expect(injected?.hasAttribute('data-cookieless')).toBe(false);
    expect(injected?.hasAttribute('data-debug')).toBe(false);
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

  test('init with invalid beforeSend throws a config error', async () => {
    const { collector } = await startFlow();
    await expect(
      Promise.resolve().then(() =>
        destination.init?.({
          id: 'a7s',
          config: {
            loadScript: true,
            settings: { siteKey: 'site_1', beforeSend: 'window.filter()' },
          },
          env: examples.env.push,
          logger: createLogger(),
          collector,
        }),
      ),
    ).rejects.toMatchObject({
      code: 'config',
    });
  });

  describe('one A7s Analytics script per src on a page', () => {
    const pageEnv = (): DestinationA7s.Env => ({
      window: {},
      document: mockScriptDocument(),
    });
    const init = async (
      siteKey: string,
      env: DestinationA7s.Env,
      scriptUrl?: string,
    ) => {
      const { collector } = await startFlow();
      return destination.init?.({
        id: 'a7s',
        config: {
          loadScript: true,
          settings: { siteKey, ...(scriptUrl ? { scriptUrl } : {}) },
        },
        env,
        logger: createLogger(),
        collector,
      });
    };

    test('a second destination for another siteKey throws a config error', async () => {
      const env = pageEnv();
      await init('site_first', env);
      await expect(
        Promise.resolve().then(() => init('site_second', env)),
      ).rejects.toMatchObject({ code: 'config' });
    });

    test('a second destination for the same siteKey reuses the script', async () => {
      const env = pageEnv();
      await init('site_same', env);
      await expect(
        Promise.resolve().then(() => init('site_same', env)),
      ).resolves.toBeDefined();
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

    test('custom event omits second argument when no scalar props exist', async () => {
      const a7sMock = jest.fn();
      await elb('walker destination', {
        code: { ...destination, env: { window: { a7s: a7sMock } } },
        config: {},
      });

      await elb({ name: 'cta click', data: { nested: { ignored: true } } });
      expect(a7sMock).toHaveBeenCalledTimes(1);
      expect(a7sMock.mock.calls[0]).toEqual(['cta click']);
    });

    test('custom event keeps only finite scalar properties', async () => {
      const a7sMock = jest.fn();
      await elb('walker destination', {
        code: { ...destination, env: { window: { a7s: a7sMock } } },
        config: {
          mapping: {
            cta: {
              click: {
                name: 'cta_click',
                data: {
                  map: {
                    plan: 'data.plan',
                    seats: 'data.seats',
                    annual: 'data.annual',
                    nested: 'data.nested',
                    badNumber: 'data.badNumber',
                  },
                },
              },
            },
          },
        },
      });

      await elb({
        name: 'cta click',
        data: {
          plan: 'pro',
          seats: 5,
          annual: true,
          nested: { ignored: true },
          badNumber: Number.NaN,
        },
      });
      expect(a7sMock).toHaveBeenCalledTimes(1);
      expect(a7sMock.mock.calls[0]).toEqual([
        'cta_click',
        { plan: 'pro', seats: 5, annual: true },
      ]);
    });

    test('revenue normalizes lowercase currency, allows zero amount, and omits empty orderId', async () => {
      const a7sMock = jest.fn();
      await elb('walker destination', {
        code: { ...destination, env: { window: { a7s: a7sMock } } },
        config: {
          mapping: {
            order: {
              complete: {
                name: 'revenue',
                data: {
                  map: {
                    amount: 'data.amount',
                    currency: 'data.currency',
                    orderId: 'data.orderId',
                  },
                },
              },
            },
          },
        },
      });

      await elb({
        name: 'order complete',
        data: { amount: 0, currency: 'usd' },
      });
      expect(a7sMock).toHaveBeenCalledTimes(1);
      expect(a7sMock.mock.calls[0]).toEqual([
        'revenue',
        { amount: 0, currency: 'USD' },
      ]);
      expect('orderId' in a7sMock.mock.calls[0][1]).toBe(false);
    });

    test.each([
      ['missing amount', { currency: 'USD' }],
      ['negative amount', { amount: -10, currency: 'USD' }],
      ['NaN amount', { amount: Number.NaN, currency: 'USD' }],
      ['missing currency', { amount: 19.99 }],
      ['invalid currency length', { amount: 19.99, currency: 'US' }],
      ['non-letter currency', { amount: 19.99, currency: '12$' }],
    ])('revenue with %s fails with missing-input', async (_label, data) => {
      const a7sMock = jest.fn();
      await elb('walker destination', {
        code: { ...destination, env: { window: { a7s: a7sMock } } },
        config: {
          mapping: {
            order: {
              complete: {
                name: 'revenue',
                data: {
                  map: {
                    amount: 'data.amount',
                    currency: 'data.currency',
                  },
                },
              },
            },
          },
        },
      });

      const result = await elb({ name: 'order complete', data });
      expect(result.failed).toBeDefined();
      const failed = Object.values(result.failed ?? {})[0];
      expect(failed?.reason?.code).toBe('missing-input');
      expect(a7sMock).not.toHaveBeenCalled();
    });

    test('reserved event name "visitor" fails with config error', async () => {
      const a7sMock = jest.fn();
      await elb('walker destination', {
        code: { ...destination, env: { window: { a7s: a7sMock } } },
        config: { mapping: { user: { identify: { name: 'visitor' } } } },
      });

      const result = await elb({ name: 'user identify' });
      const failed = Object.values(result.failed ?? {})[0];
      expect(failed?.reason?.code).toBe('config');
      expect(a7sMock).not.toHaveBeenCalled();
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
