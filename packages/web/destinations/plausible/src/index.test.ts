import type { Logger, WalkerOS } from '@walkeros/core';
import type { DestinationPlausible } from '.';
import type { DestinationWeb } from '@walkeros/web-core';
import { startFlow } from '@walkeros/collector';
import { createLogger, getEvent, Level, mockEnv } from '@walkeros/core';
import { mockScriptDocument } from '@walkeros/web-core/dev';
import { destinationPlausible } from '.';
import { examples } from './dev';
import { SettingsSchema } from './schemas';

describe('destination plausible', () => {
  let elb: WalkerOS.Elb;
  let destination: DestinationPlausible.Destination;

  let calls: Array<{ path: string[]; args: unknown[] }>;
  let testEnv: DestinationWeb.Env;
  let createElementMock: jest.Mock;
  let appendChildMock: jest.Mock;

  const event = getEvent();
  const script = 'https://plausible.io/js/script.manual.revenue.js';

  beforeEach(async () => {
    destination = jest.requireActual('.').default;

    jest.clearAllMocks();
    calls = [];

    // Set up Jest mocks
    createElementMock = jest.fn(() => ({
      src: '',
      dataset: {},
      setAttribute: jest.fn(),
      removeAttribute: jest.fn(),
    }));
    appendChildMock = jest.fn();

    // Create test environment using example env with call interceptor
    testEnv = mockEnv(examples.env.push, (path, args) => {
      calls.push({ path, args });
    });

    // Replace document methods with Jest mocks after proxy creation
    if (testEnv.document) {
      testEnv.document.createElement = createElementMock;
      (testEnv.document.head as { appendChild: jest.Mock }).appendChild =
        appendChildMock;
      testEnv.document.querySelector = jest.fn();
    }

    ({ elb } = await startFlow());
  });

  afterEach(() => {});

  test('init', async () => {
    // Use init environment where plausible is undefined
    const initEnv = examples.env.init;
    expect(initEnv?.window.plausible).not.toBeDefined();

    const destinationWithEnv = {
      ...destination,
      env: initEnv,
    };
    elb('walker destination', { code: destinationWithEnv, config: {} });

    await elb(event);
    // After init() is called, plausible should be defined
    expect(initEnv?.window.plausible).toBeDefined();
  });

  // loadVendor injects into the page's document, once per src
  test('init with script load and domain', async () => {
    const domain = 'walkeros.io';
    const destinationWithEnv = {
      ...destination,
      env: { window: { plausible: jest.fn() } },
    };
    elb('walker destination', {
      code: destinationWithEnv,
      config: { loadScript: true, settings: { domain } },
    });

    await elb(event);

    const injected = document.querySelector<HTMLScriptElement>(
      'script[data-walkeros-vendor]',
    );
    expect(injected?.src).toBe(script);
    expect(injected?.dataset.domain).toBe(domain);
  });

  // Plausible attributes every event to data-domain: without it, none counts
  test('init with script load and no domain throws a config error naming domain', async () => {
    const { collector } = await startFlow();
    await expect(
      Promise.resolve().then(() =>
        destination.init?.({
          id: 'plausible',
          config: { loadScript: true, settings: {} },
          env: examples.env.push,
          logger: createLogger(),
          collector,
        }),
      ),
    ).rejects.toMatchObject({
      code: 'config',
      message: 'Plausible with loadScript needs settings domain',
    });
  });

  // A page runs one Plausible script, which reads its data-domain once
  describe('one Plausible script per page', () => {
    const page = (): DestinationPlausible.Env => ({
      window: { plausible: jest.fn() },
      document: mockScriptDocument(),
    });
    const flow = (env: DestinationPlausible.Env, ...domains: string[]) =>
      startFlow({
        destinations: Object.fromEntries(
          domains.map((domain, i) => [
            `plausible${i}`,
            {
              code: { ...destinationPlausible, env },
              config: { loadScript: true, settings: { domain } },
            },
          ]),
        ),
      });

    test('a second destination for another domain fails init with a config error naming both domains', async () => {
      const env = page();
      const { elb } = await flow(env, 'a.com', 'b.com');

      const result = await elb(event);

      expect(Object.keys(result.done ?? {})).toEqual(['plausible0']);
      expect(result.failed?.plausible1?.reason).toMatchObject({
        code: 'config',
        message: `Vendor script ${script} already runs on this page with data-domain="a.com", not "b.com"`,
      });
      expect(env.window.plausible).toHaveBeenCalledTimes(1);
    });

    test('a comma-separated domain list loads one script with that data-domain', async () => {
      const doc = mockScriptDocument();
      const { elb } = await flow({ ...page(), document: doc }, 'a.com,b.com');

      expect((await elb(event)).ok).toBe(true);
      const scripts = doc.querySelectorAll('script');
      expect(scripts).toHaveLength(1);
      expect(scripts[0].getAttribute('data-domain')).toBe('a.com,b.com');
    });
  });

  test.each([
    ['example.com', true],
    ['a.com,b.com', true],
    ['a.com,', false],
    ['https://a.com', false],
  ])('settings domain %s is valid: %s', (domain, valid) => {
    expect(SettingsSchema.safeParse({ domain }).success).toBe(valid);
  });
});

describe('destination plausible rule data', () => {
  it('reports a rule data that is not an object once and sends the event without it', async () => {
    const run = async (rule: object) => {
      const plausible = jest.fn();
      const lines: Array<[Level, string, unknown]> = [];
      const handler: Logger.Handler = (level, message, context) => {
        lines.push([level, message, context]);
      };
      const { elb } = await startFlow({
        logger: { handler },
        destinations: {
          plausible: {
            code: { ...destinationPlausible, env: { window: { plausible } } },
            config: { mapping: { product: { view: rule } } },
          },
        },
      });
      await elb(getEvent('product view'));
      return {
        calls: plausible.mock.calls,
        errors: lines.filter(([level]) => level === Level.ERROR),
      };
    };

    const plain = await run({});
    const bad = await run({ data: 'data.id' });

    expect(bad.calls).toEqual(plain.calls);
    expect(bad.calls).toHaveLength(1);
    expect(plain.errors).toEqual([]);
    expect(bad.errors).toHaveLength(1);
    expect(bad.errors[0][1]).toBe(
      'Mapped data is not an object and is not sent',
    );
    expect(bad.errors[0][2]).toMatchObject({ code: 'not-sent' });
  });
});

describe('destination plausible settings and calls', () => {
  async function run(
    config: DestinationPlausible.Config,
    ...events: WalkerOS.DeepPartialEvent[]
  ) {
    const plausible = jest.fn();
    const document = mockScriptDocument();
    const lines: Array<[Level, string, unknown]> = [];
    const { elb } = await startFlow({
      logger: {
        level: 'WARN',
        handler: (level, message, context) => {
          lines.push([level, message, context]);
        },
      },
      destinations: {
        plausible: {
          code: {
            ...destinationPlausible,
            env: { window: { plausible }, document },
          },
          config,
        },
      },
    });
    for (const pushed of events) expect((await elb(pushed)).ok).toBe(true);
    const warnings = lines.filter(([level]) => level === Level.WARN);
    return { calls: plausible.mock.calls, document, warnings };
  }

  test('loadScript sends to settings.api through data-api', async () => {
    const { document } = await run(
      {
        loadScript: true,
        settings: {
          domain: 'example.com',
          api: 'https://example.com/stats/event',
        },
      },
      getEvent('page view'),
    );

    const [loaded] = document.querySelectorAll('script');
    expect([
      loaded?.src,
      loaded?.getAttribute('data-domain'),
      loaded?.getAttribute('data-api'),
    ]).toEqual([
      'https://plausible.io/js/script.manual.revenue.js',
      'example.com',
      'https://example.com/stats/event',
    ]);
  });

  test.each<[string, DestinationPlausible.Settings]>([
    ['domain', { domain: 'example.com' }],
    ['api', { api: 'https://example.com/stats/event' }],
  ])(
    'without loadScript settings.%s writes one WARN',
    async (key, settings) => {
      const { warnings } = await run({ settings }, getEvent('page view'));

      expect(warnings.map(([, message]) => message)).toEqual([
        `Plausible settings.${key} has no effect without loadScript`,
      ]);
    },
  );

  test.each<[string, { [key: string]: WalkerOS.Property }]>([
    [
      'props: 31 keys, Plausible keeps 30',
      {
        props: Object.fromEntries(
          Array.from({ length: 31 }, (_, i) => [`k${i}`, i]),
        ),
      },
    ],
    ['props: a name over 300 characters', { props: { ['n'.repeat(301)]: 1 } }],
    [
      'props.long: value over 2000 characters',
      { props: { long: 'x'.repeat(2001) } },
    ],
    ['props.list: not a scalar', { props: { list: ['a', 'b'] } }],
    ['title: not read by the script', { title: 'x' }],
  ])('sends %s unchanged, with one WARN', async (problem, options) => {
    const { calls, warnings } = await run(
      { mapping: { entity: { action: { data: { value: options } } } } },
      getEvent('entity action'),
    );

    expect(calls).toEqual([['entity action', options]]);
    expect(warnings.map(([, message, context]) => [message, context])).toEqual([
      [
        expect.stringContaining('Plausible will not keep some mapped values'),
        expect.objectContaining({ code: 'mapping', mappingKey: problem }),
      ],
    ]);
  });
});
