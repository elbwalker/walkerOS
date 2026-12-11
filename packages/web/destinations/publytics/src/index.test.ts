import type { WalkerOS } from '@walkeros/core';
import type { DestinationPublytics } from '.';
import type { DestinationWeb } from '@walkeros/web-core';
import { startFlow } from '@walkeros/collector';
import { createLogger, getEvent, mockEnv } from '@walkeros/core';
import { mockScriptDocument } from '@walkeros/web-core/dev';
import { examples } from './dev';

describe('destination publytics', () => {
  let elb: WalkerOS.Elb;
  let destination: DestinationPublytics.Destination;

  let calls: Array<{ path: string[]; args: unknown[] }>;
  let testEnv: DestinationWeb.Env;
  let createElementMock: jest.Mock;
  let appendChildMock: jest.Mock;

  const event = getEvent();
  const script = 'https://api.publytics.net/js/script.manual.min.js';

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
    // Use init environment where publytics is undefined
    const initEnv = examples.env.init;
    expect(initEnv?.window.publytics).not.toBeDefined();

    const destinationWithEnv = {
      ...destination,
      env: initEnv,
    };
    elb('walker destination', { code: destinationWithEnv, config: {} });

    await elb(event);
    // After init() is called, publytics should be defined
    expect(initEnv?.window.publytics).toBeDefined();
  });

  // loadVendor injects into the page's document, once per src
  test('init with script load and domain', async () => {
    const domain = 'walkeros.io/AbC123';
    const destinationWithEnv = {
      ...destination,
      env: { window: { publytics: jest.fn() } },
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

  // Publytics attributes every event to data-domain: without it, none counts
  test('init with script load and no domain throws a config error naming domain', async () => {
    const { collector } = await startFlow();
    await expect(
      Promise.resolve().then(() =>
        destination.init?.({
          id: 'publytics',
          config: { loadScript: true, settings: {} },
          env: examples.env.push,
          logger: createLogger(),
          collector,
        }),
      ),
    ).rejects.toMatchObject({
      code: 'config',
      message: 'Publytics with loadScript needs settings domain',
    });
  });
  // The page runs one Publytics script, so several sites share one destination
  describe('one Publytics script per page', () => {
    const page = (): DestinationPublytics.Env => ({
      window: {},
      document: mockScriptDocument(),
    });
    const init = async (domain: string, env: DestinationPublytics.Env) => {
      const { collector } = await startFlow();
      return destination.init?.({
        id: 'publytics',
        config: { loadScript: true, settings: { domain } },
        env,
        logger: createLogger(),
        collector,
      });
    };

    test('a second destination for other sites throws a config error', async () => {
      const env = page();
      await init('example.com/AbC123', env);
      await expect(
        Promise.resolve().then(() => init('other.com/XyZ789', env)),
      ).rejects.toMatchObject({ code: 'config' });
    });

    test('a second destination for the same sites reuses the script', async () => {
      const env = page();
      await init('a.com/AAA111,b.com/BBB222', env);
      await expect(
        Promise.resolve().then(() => init('b.com/BBB222, a.com/AAA111', env)),
      ).resolves.toBeDefined();
    });
  });
});
