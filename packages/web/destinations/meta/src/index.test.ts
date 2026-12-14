import type { WalkerOS } from '@walkeros/core';
import type { DestinationMeta } from '.';
import { startFlow } from '@walkeros/collector';
import { getEvent, clone } from '@walkeros/core';
import { examples } from './dev';

describe('Destination Meta Pixel', () => {
  let elb: WalkerOS.Elb;
  let destination: DestinationMeta.Destination;

  const mockFn = jest.fn();

  const event = getEvent();
  const pixelId = '1234567890';

  const testEnv = clone(examples.env.push);
  testEnv.window.fbq = mockFn;
  testEnv.window._fbq = mockFn;

  beforeEach(async () => {
    destination = jest.requireActual('.').default;

    jest.clearAllMocks();

    ({ elb } = await startFlow());
  });

  afterEach(() => {});

  test('init', async () => {
    const initEnv = clone(examples.env.init);
    expect(initEnv?.window.fbq).not.toBeDefined();

    const destinationWithEnv = {
      ...destination,
      env: initEnv,
    };
    elb('walker destination', {
      code: destinationWithEnv,
      config: { settings: { pixelId } },
    });

    await elb(event);
    expect(initEnv?.window.fbq).toBeDefined();
  });

  test('init with load script', async () => {
    const destinationWithEnv = {
      ...destination,
      env: clone(examples.env.push),
    };
    elb('walker destination', {
      code: destinationWithEnv,
      config: {
        settings: { pixelId },
        loadScript: true,
      },
    });

    await elb(event);

    const script = document.querySelector(
      'script[src="https://connect.facebook.net/en_US/fbevents.js"]',
    );
    expect(script?.hasAttribute('data-walkeros-vendor')).toBe(true);
  });

  test('consent revocation reaches the pixel of a gated destination', async () => {
    const calls: unknown[][] = [];
    const env = clone(examples.env.push);
    env.window.fbq = (...args: unknown[]) => {
      calls.push(args);
    };
    elb('walker destination', {
      code: { ...destination, env },
      config: { consent: { marketing: true }, settings: { pixelId } },
    });

    await elb('walker consent', { marketing: true });
    await elb(event);
    await elb('walker consent', { marketing: false });

    expect(calls).toEqual([
      ['init', pixelId],
      ['consent', 'grant'],
      ['trackSingle', pixelId, event.name, {}, { eventID: event.id }],
      ['consent', 'revoke'],
    ]);
  });

  const autoConfigs: [boolean | undefined, unknown[][]][] = [
    [
      false,
      [
        ['set', 'autoConfig', false, pixelId],
        ['init', pixelId],
      ],
    ],
    [undefined, [['init', pixelId]]],
    [true, [['init', pixelId]]],
  ];
  test.each(autoConfigs)(
    'autoConfig %p makes these calls before the first track: %j',
    async (autoConfig, before) => {
      const calls: unknown[][] = [];
      const env = clone(examples.env.push);
      env.window.fbq = (...args: unknown[]) => {
        calls.push(args);
      };

      const { elb } = await startFlow({
        destinations: {
          meta: {
            code: { ...destination, env },
            config: { settings: { pixelId, autoConfig } },
          },
        },
      });
      await elb(event);

      expect(calls).toEqual([
        ...before,
        ['trackSingle', pixelId, event.name, {}, { eventID: event.id }],
      ]);
    },
  );

  test('push', async () => {
    const destinationWithEnv = {
      ...destination,
      env: testEnv,
    };
    elb('walker destination', {
      code: destinationWithEnv,
      config: { settings: { pixelId } },
    });
    await elb(event);
    expect(mockFn).toHaveBeenCalledWith(
      'trackSingle',
      pixelId,
      event.name,
      {},
      { eventID: event.id },
    );
  });

  test('push standard event', async () => {
    const destinationWithEnv = {
      ...destination,
      env: testEnv,
    };
    elb('walker destination', {
      code: destinationWithEnv,
      config: {
        settings: { pixelId },
        mapping: {
          entity: { action: { settings: { trackCustom: 'foo' } } },
        },
      },
    });
    await elb(event);
    expect(mockFn).toHaveBeenCalledWith(
      'trackSingleCustom',
      pixelId,
      'foo',
      {},
      { eventID: event.id },
    );
  });

  test('two destinations with two accounts each send only to their own', async () => {
    // Meta's pixel: track fires on every initialized pixel, trackSingle on the one it names
    const received: Record<string, string[]> = {};
    const fbq = (method: unknown, ...args: unknown[]) => {
      if (method === 'init') received[String(args[0])] = [];
      if (method === 'track' || method === 'trackCustom')
        for (const events of Object.values(received))
          events.push(String(args[0]));
      if (method === 'trackSingle' || method === 'trackSingleCustom')
        received[String(args[0])].push(String(args[1]));
    };
    fbq('init', 'page-pixel');
    const env = clone(examples.env.push);
    env.window.fbq = fbq;

    const { elb } = await startFlow({
      destinations: {
        a: {
          code: { ...destination, env },
          config: { settings: { pixelId: 'pixel-a' } },
        },
        b: {
          code: { ...destination, env },
          config: {
            settings: { pixelId: 'pixel-b' },
            mapping: {
              product: { add: { settings: { trackCustom: 'AddCustom' } } },
            },
          },
        },
      },
    });
    await elb(getEvent('product add'));

    expect(received).toEqual({
      'page-pixel': [],
      'pixel-a': ['product add'],
      'pixel-b': ['AddCustom'],
    });
  });

  const stubbed: [string, DestinationMeta.Rules | undefined, string][] = [
    ['trackSingle', undefined, 'product add'],
    [
      'trackSingleCustom',
      { product: { add: { settings: { trackCustom: 'AddCustom' } } } },
      'AddCustom',
    ],
  ];
  test.each(stubbed)(
    'the fbq stub queues %s until fbevents.js loads',
    async (method, mapping, name) => {
      const env = clone(examples.env.init);
      const queued = getEvent('product add');

      const { elb } = await startFlow({
        destinations: {
          meta: {
            code: { ...destination, env },
            config: { settings: { pixelId }, mapping },
          },
        },
      });
      await elb(queued);

      expect(env?.window.fbq).toHaveProperty('queue', [
        ['init', pixelId],
        [method, pixelId, name, {}, { eventID: queued.id }],
      ]);
    },
  );
});
