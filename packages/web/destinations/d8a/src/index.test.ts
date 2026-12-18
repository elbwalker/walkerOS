// The real @d8a-tech/wt package is ESM and can't be parsed by Jest's
// default CommonJS transformer. Tests always wire their own mock via
// `env.installD8a`, so the real module is never invoked; we stub the
// import with a no-op installer to let Jest load the destination file.
jest.mock(
  '@d8a-tech/wt',
  () => ({
    __esModule: true,
    installD8a: () => ({
      dataLayerName: 'd8aLayer',
      globalName: 'd8a',
      consumer: {
        start: () => {},
        stop: () => {},
        getState: () => ({}),
        setOnEvent: () => {},
        setOnConfig: () => {},
      },
      dispatcher: {
        enqueueEvent: () => {},
        flush: async () => ({ sent: 0 }),
        flushNow: async () => ({ sent: 0 }),
        attachLifecycleFlush: () => {},
      },
    }),
  }),
  { virtual: true },
);

import type { Destination, Logger, Mapping, WalkerOS } from '@walkeros/core';
import type { D8aFn, InstallD8aOptions, InstallD8aResult } from '@d8a-tech/wt';
import { createMockLogger, getEvent, isObject, Level } from '@walkeros/core';
import { startFlow } from '@walkeros/collector';
import { applyExample } from '@walkeros/core/dev';
import { examples } from './dev';
import { destinationD8a, resetConsentState } from './index';
import type { Env, Rule, Settings } from './types';

const INIT_DATE_MS = 1700000000000;

type CallRecord = [string, ...unknown[]];

const initExample = examples.step.init;
const initOwn = applyExample(initExample);
const initConfig = { ...initOwn.config, settings: initOwn.settings };
const initSettings = isObject(initOwn.settings) ? initOwn.settings : {};
const initOut = (initExample.out ?? []) as ReadonlyArray<CallRecord>;

const noopLogger = createMockLogger();

function createInstallD8a(
  calls: CallRecord[],
  installs: InstallD8aOptions[] = [],
): Env['installD8a'] {
  return (opts?: InstallD8aOptions): InstallD8aResult => {
    installs.push(opts ?? {});
    const windowRef = opts?.windowRef as Env['window'];
    const globalName = opts?.globalName || 'd8a';
    const dataLayerName = opts?.dataLayerName || 'd8aLayer';
    const d8a: D8aFn = Object.assign(
      (...args: unknown[]) => {
        calls.push(['window.d8a', ...args]);
      },
      {
        js: jest.fn(),
        config: jest.fn(),
        event: jest.fn(),
        set: jest.fn(),
        consent: jest.fn(),
      },
    );

    windowRef[dataLayerName] = windowRef[dataLayerName] || [];
    windowRef[globalName] = d8a;

    return {
      dataLayerName,
      globalName,
      consumer: {
        start: () => {},
        stop: () => {},
        getState: () => ({}),
        setOnEvent: () => {},
        setOnConfig: () => {},
      },
      dispatcher: {
        enqueueEvent: () => {},
        flush: async () => ({ sent: 0 }),
        flushNow: async () => ({ sent: 0 }),
        attachLifecycleFlush: () => {},
      },
    };
  };
}

function makeTestEnv(): { env: Env; calls: CallRecord[] } {
  const calls: CallRecord[] = [];
  return {
    calls,
    env: {
      installD8a: createInstallD8a(calls),
      window: {},
    },
  };
}

describe('d8a web destination -- step examples', () => {
  beforeEach(() => {
    resetConsentState();
    jest.useFakeTimers();
    jest.setSystemTime(new Date(INIT_DATE_MS));
  });

  afterEach(() => {
    jest.useRealTimers();
  });

  it('init', async () => {
    const { env, calls } = makeTestEnv();
    const dest = jest.requireActual('./').default;

    await dest.init({
      id: 'd8a',
      config: initConfig,
      env,
      logger: noopLogger,
      collector: {} as Destination.Context['collector'],
    });

    expect(calls).toEqual(initOut);
  });

  const stepEntries = Object.entries(examples.step).filter(
    ([name]) => name !== 'init',
  );

  it.each(stepEntries)('%s', async (_name, example) => {
    const { env, calls } = makeTestEnv();
    const dest = jest.requireActual('./').default;
    const { elb } = await startFlow();

    const event = example.in as WalkerOS.Event;
    const mapping = example.mapping
      ? { [event.entity]: { [event.action]: example.mapping } }
      : undefined;

    elb('walker destination', {
      code: { ...dest, env },
      config: { ...initConfig, mapping },
    });

    if (example.command) {
      const cmd = `walker ${example.command}` as 'walker consent';
      await elb(cmd, example.in as WalkerOS.Consent);
    } else {
      await elb(event);
    }

    const actual = calls.slice(initOut.length);
    expect(actual).toEqual(example.out);
  });

  it('decides a field mapped from two groups from the whole consent state', async () => {
    const { env, calls } = makeTestEnv();
    const dest = jest.requireActual('./').default;
    const { elb } = await startFlow();

    elb('walker destination', {
      code: { ...dest, env },
      config: {
        ...initConfig,
        settings: {
          ...(isObject(initConfig.settings) ? initConfig.settings : {}),
          como: {
            analytics: 'analytics_storage',
            functional: 'analytics_storage',
          },
        },
      },
    });

    await elb('walker consent', { analytics: true });
    // The second command changes only functional; analytics stays granted
    await elb('walker consent', { functional: true });

    const updates = calls.filter(
      ([, command, target]) => command === 'consent' && target === 'update',
    );
    expect(updates[updates.length - 1]).toEqual([
      'window.d8a',
      'consent',
      'update',
      { analytics_storage: 'granted' },
    ]);
  });

  it.each(stepEntries.filter(([, example]) => !example.command))(
    '%s as published',
    async (_name, example) => {
      const { env, calls } = makeTestEnv();
      const dest = jest.requireActual('./').default;
      const { elb } = await startFlow();

      const event = example.in as WalkerOS.Event;
      const rule = isObject(example.mapping) ? example.mapping : undefined;
      const mapping = rule
        ? { [event.entity]: { [event.action]: rule } }
        : undefined;

      elb('walker destination', {
        code: { ...dest, env },
        config: { ...initConfig, mapping },
      });
      await elb(event);

      expect(calls.slice(initOut.length)).toEqual(example.out);
    },
  );
});

describe('d8a web destination -- consent bridge', () => {
  it.each<[string, Partial<Settings>, string]>([
    ['the own queue name', {}, 'd8aLayerGtag'],
    ['a set queue name', { dataLayerName: 'd8bLayer' }, 'd8bLayerGtag'],
    ['a named gtag layer', { gtagDataLayerName: 'dataLayer' }, 'dataLayer'],
  ])(
    'installs the consent bridge on %s',
    async (_, settings, gtagDataLayerName) => {
      const calls: CallRecord[] = [];
      const installs: InstallD8aOptions[] = [];
      const env = { installD8a: createInstallD8a(calls, installs), window: {} };
      const { elb } = await startFlow({
        destinations: {
          d8a: {
            code: { ...destinationD8a, env },
            config: { settings: { ...initSettings, ...settings } },
          },
        },
      });
      await elb(getEvent('page view'));

      expect(installs).toEqual([
        expect.objectContaining({ gtagDataLayerName }),
      ]);
      const [, , , params] = calls.find(([, c]) => c === 'config') ?? [];
      expect(params).not.toHaveProperty('gtagDataLayerName');
    },
  );
});

describe('d8a web destination -- page_location', () => {
  const pageView = getEvent('page view', {
    source: { type: 'browser', schema: '4', url: 'https://www.example.com/a' },
  });

  it.each<[string, WalkerOS.Event, Rule, Partial<Settings>, unknown]>([
    [
      'a mapped page_location wins',
      pageView,
      { data: { map: { page_location: { value: 'https://mapped/' } } } },
      {},
      'https://mapped/',
    ],
    [
      'settings.page_location set',
      pageView,
      {},
      { page_location: 'https://set/' },
      undefined,
    ],
    ['no source.url', getEvent('page view'), {}, {}, undefined],
  ])('%s', async (_, event, rule, settings, expected) => {
    const { env, calls } = makeTestEnv();
    const { elb } = await startFlow({
      destinations: {
        d8a: {
          code: { ...destinationD8a, env },
          config: {
            ...initConfig,
            settings: { ...initSettings, ...settings },
            mapping: { page: { view: rule } },
          },
        },
      },
    });

    await elb(event);

    const [, , , params] = calls.find(([, c]) => c === 'event') ?? [];
    expect(isObject(params) ? params.page_location : 'no event').toEqual(
      expected,
    );
  });
});

describe('d8a web destination -- several properties', () => {
  it('sends each event of two destinations on one globalName only to their own property', async () => {
    const calls: CallRecord[] = [];
    const env: Env = { installD8a: createInstallD8a(calls), window: {} };
    const destination = (property_id: string) => ({
      code: { ...destinationD8a, env },
      config: {
        settings: {
          property_id,
          server_container_url: `https://global.t.d8a.tech/${property_id}/d/c`,
        },
      },
    });
    const { elb } = await startFlow({
      destinations: {
        first: destination('property-1'),
        second: destination('property-2'),
      },
    });

    await elb(getEvent('page view'));
    await elb(getEvent('product add'));

    expect(calls.filter(([, command]) => command === 'event')).toEqual([
      ['window.d8a', 'event', 'page_view', { send_to: 'property-1' }],
      ['window.d8a', 'event', 'page_view', { send_to: 'property-2' }],
      [
        'window.d8a',
        'event',
        'product_add',
        expect.objectContaining({ send_to: 'property-1' }),
      ],
      [
        'window.d8a',
        'event',
        'product_add',
        expect.objectContaining({ send_to: 'property-2' }),
      ],
    ]);
  });
});

describe('d8a web destination -- data', () => {
  const settings = isObject(initConfig.settings) ? initConfig.settings : {};

  /** The params of each d8a event call through a real collector. */
  async function send(
    config: { data?: Mapping.Value; settingsData?: Mapping.Value },
    rule: Rule,
    handler?: Logger.Handler,
  ) {
    const { env, calls } = makeTestEnv();
    const { elb } = await startFlow({
      logger: { handler },
      destinations: {
        d8a: {
          code: { ...destinationD8a, env },
          config: {
            ...initConfig,
            data: config.data,
            settings: { ...settings, data: config.settingsData },
            mapping: { product: { view: rule } },
          },
        },
      },
    });
    const result = await elb(
      getEvent('product view', {
        user: { id: 'us3r', email: 'person@example.com' },
      }),
    );
    expect(result.ok).toBe(true);
    return calls
      .filter(([, command]) => command === 'event')
      .map(([, , , params]) => params);
  }

  it('keeps a field the rule removes out, also when config.data or settings.data maps it', async () => {
    const [params] = await send(
      {
        data: { map: { id: 'data.id', email: 'user.email' } },
        settingsData: { map: { email: 'user.email' } },
      },
      { remove: ['email'] },
    );

    expect(params).toMatchObject({ id: 'ers' });
    expect(params).not.toHaveProperty('email');
  });

  it('lets the rule win over config.data for one key', async () => {
    let runs = 0;
    const counted = () => (runs += 1);

    const [params] = await send(
      { data: { map: { item_id: { value: 'c' }, counted: { fn: counted } } } },
      { data: { map: { item_id: { value: 'r' } } } },
    );

    expect(params).toMatchObject({ item_id: 'r' });
    expect(runs).toBe(1);
  });

  it('reports a rule data that is not an object once and sends the event without it', async () => {
    const errors: [string, Logger.LogContext][] = [];
    const handler: Logger.Handler = (level, message, context) => {
      if (level === Level.ERROR) errors.push([message, context]);
    };

    const sent = await send({}, { data: 'data.id' }, handler);

    expect(sent).toEqual(await send({}, {}));
    expect(errors).toEqual([
      [
        'Mapped data is not an object and is not sent',
        expect.objectContaining({ code: 'not-sent' }),
      ],
    ]);
  });
});
