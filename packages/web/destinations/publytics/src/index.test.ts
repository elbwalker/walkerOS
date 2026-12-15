import type { WalkerOS } from '@walkeros/core';
import type { DestinationPublytics } from '.';
import type { DestinationWeb } from '@walkeros/web-core';
import { startFlow } from '@walkeros/collector';
import { createLogger, getEvent, mockEnv } from '@walkeros/core';
import { mockScriptDocument } from '@walkeros/web-core/dev';
import { destinationPublytics } from '.';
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

  // A page runs one Publytics script, which reads its data-domain once
  test('a second destination for other sites fails init with a config error naming both', async () => {
    const env: DestinationPublytics.Env = {
      window: { publytics: jest.fn() },
      document: mockScriptDocument(),
    };
    const { elb } = await startFlow({
      destinations: Object.fromEntries(
        ['example.com/AbC123', 'other.com/XyZ789'].map((domain, i) => [
          `publytics${i}`,
          {
            code: { ...destinationPublytics, env },
            config: { loadScript: true, settings: { domain } },
          },
        ]),
      ),
    });

    const result = await elb(event);

    expect(Object.keys(result.done ?? {})).toEqual(['publytics0']);
    expect(result.failed?.publytics1?.reason).toMatchObject({
      code: 'config',
      message: `Vendor script ${script} already runs on this page with data-domain="example.com/AbC123", not "other.com/XyZ789"`,
    });
    expect(env.window.publytics).toHaveBeenCalledTimes(1);
  });
});
