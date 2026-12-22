import type { Logger, WalkerOS } from '@walkeros/core';
import type { DestinationMeta } from '.';
import { destinationMeta } from '.';
import { startFlow } from '@walkeros/collector';
import { getEvent, clone, Level } from '@walkeros/core';
import { examples, schemas } from './dev';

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

describe('Destination Meta Pixel rule data', () => {
  it('reports a rule data that is not an object once and sends the event without it', async () => {
    const run = async (rule: object) => {
      const calls: unknown[][] = [];
      const lines: Array<[Level, string, unknown]> = [];
      const handler: Logger.Handler = (level, message, context) => {
        lines.push([level, message, context]);
      };
      const env = clone(examples.env.push);
      env.window.fbq = (...args: unknown[]) => {
        calls.push(args);
      };
      env.window._fbq = env.window.fbq;
      const { elb } = await startFlow({
        logger: { handler },
        destinations: {
          meta: {
            code: { ...jest.requireActual('.').default, env },
            config: {
              settings: { pixelId: '1234567890' },
              mapping: { product: { view: rule } },
            },
          },
        },
      });
      await elb(getEvent('product view'));
      return {
        calls,
        errors: lines.filter(([level]) => level === Level.ERROR),
      };
    };

    const plain = await run({});
    const bad = await run({ data: 'data.id' });

    expect(bad.calls).toEqual(plain.calls);
    expect(bad.calls.length).toBeGreaterThan(0);
    expect(plain.errors).toEqual([]);
    expect(bad.errors).toHaveLength(1);
    expect(bad.errors[0][1]).toBe(
      'Mapped data is not an object and is not sent',
    );
    expect(bad.errors[0][2]).toMatchObject({ code: 'not-sent' });
  });
});

describe('Destination Meta Pixel consent and settings', () => {
  const pixelId = '1234567890';
  const paused =
    'Meta pixel is paused by a consent revoke: Meta holds or drops this fire';

  it.each<[string, boolean, string[]]>([
    [
      'reports a push after a revoke as handed to a paused pixel',
      false,
      [paused],
    ],
    ['reports no push after a grant', true, []],
  ])('%s', async (_, regranted, expected) => {
    const calls: unknown[][] = [];
    const lines: Array<[string, unknown]> = [];
    const handler: Logger.Handler = (level, message, context) => {
      if (message.includes('paused')) lines.push([message, context]);
    };
    const env = clone(examples.env.push);
    env.window.fbq = (...args: unknown[]) => {
      calls.push(args);
    };
    const { elb } = await startFlow({
      logger: { handler },
      destinations: {
        meta: {
          code: { ...destinationMeta, env },
          config: { consent: { marketing: true }, settings: { pixelId } },
        },
      },
    });
    await elb('walker consent', { marketing: true });
    await elb(getEvent('page view'));
    await elb('walker consent', { marketing: false });
    if (regranted) await elb('walker consent', { marketing: true });
    calls.length = 0;
    // A held event the collector releases with the consent it came with
    const held = getEvent('product view', { consent: { marketing: true } });

    const result = await elb(held);

    expect(result.ok).toBe(true);
    expect(calls).toEqual([
      ['trackSingle', pixelId, 'product view', {}, { eventID: held.id }],
    ]);
    expect(lines.map(([message]) => message)).toEqual(expected);
    if (expected.length)
      expect(lines[0][1]).toMatchObject({
        code: 'not-sent',
        event: 'product view',
      });
  });

  it.each<[string, Record<string, unknown>, boolean]>([
    ['track', { track: 'Purchase' }, true],
    ['trackCustom', { trackCustom: 'NewsletterSignup' }, true],
    ['both', { track: 'Purchase', trackCustom: 'NewsletterSignup' }, false],
  ])('the rule schema takes one event name: %s', (_, rule, valid) => {
    const parsed = schemas.MappingSchema.safeParse(rule);

    expect(parsed.success).toBe(valid);
    if (!parsed.success)
      expect(parsed.error.issues.map(({ message }) => message)).toEqual([
        'Set track or trackCustom, not both',
      ]);
    expect(schemas.mapping).toMatchObject({
      not: { required: ['track', 'trackCustom'] },
    });
  });

  it.each([
    [
      'dataProcessingOptions',
      { options: 'LDU' },
      "Meta Pixel dataProcessingOptions is not { options: ['LDU'] or [], country?: number, state?: number }",
    ],
  ])('refuses %s at init', async (key, value, message) => {
    const calls: unknown[][] = [];
    const env = clone(examples.env.push);
    env.window.fbq = (...args: unknown[]) => {
      calls.push(args);
    };
    const { elb } = await startFlow({
      destinations: {
        meta: {
          code: { ...destinationMeta, env },
          config: { settings: { pixelId, [key]: value } },
        },
      },
    });

    const result = await elb(getEvent('product view'));

    expect(result.failed?.meta?.reason).toMatchObject({
      code: 'config',
      message,
    });
    expect(calls).toEqual([]);
  });
});
