import type { Collector, WalkerOS } from '@walkeros/core';
import {
  clone,
  createIngest,
  createMockContext,
  createMockLogger,
  getEvent,
  isObject,
  Logger,
  StepError,
} from '@walkeros/core';
import { startFlow } from '@walkeros/collector';
import { destinationMParticle } from '..';
import { examples, schemas } from '../dev';
import type { Config, Destination, Rules, Settings } from '../types';

const { env } = examples;

describe('push', () => {
  let destination: Destination;
  const apiKey = 'key';
  const apiSecret = 'secret';
  const mockSendServer = jest.fn();
  let testEnv: typeof env.push;

  beforeEach(() => {
    jest.clearAllMocks();
    mockSendServer.mockResolvedValue({ data: {} });
    testEnv = clone(env.push);
    testEnv.sendServer = mockSendServer;
    destination = jest.requireActual('../').default;
  });

  async function pushWith(
    event: WalkerOS.Event,
    config: Config,
    customEnv: typeof env.push = testEnv,
  ): Promise<void> {
    await destination.push(
      event,
      createMockContext({
        config,
        env: customEnv,
        id: 'test-mparticle',
      }),
    );
  }

  async function pushViaFlow(
    event: WalkerOS.Event,
    config: Config,
  ): Promise<void> {
    const { elb } = await startFlow();
    await elb('walker destination', {
      code: { ...destination, env: testEnv },
      config: config,
    });
    await elb(event);
  }

  test('posts to default us1 endpoint with Basic auth and JSON content type', async () => {
    const event = getEvent('product view', {
      timestamp: 1700000100000,
      user: { id: 'u1' },
    });
    const config: Config = {
      settings: {
        apiKey,
        apiSecret,
        pod: 'us1',
        environment: 'production',
        userIdentities: { customer_id: 'user.id' },
      },
    };

    await pushWith(event, config);

    expect(mockSendServer).toHaveBeenCalledTimes(1);
    const [url, body, options] = mockSendServer.mock.calls[0];
    expect(url).toBe('https://s2s.mparticle.com/v2/events');
    const parsed = JSON.parse(body as string);
    expect(parsed.events[0].event_type).toBe('custom_event');
    expect(parsed.events[0].data.custom_event_type).toBe('other');
    expect(parsed.user_identities).toEqual({ customer_id: 'u1' });
    expect(parsed.environment).toBe('production');
    expect(options.headers.Authorization).toBe(
      `Basic ${Buffer.from(`${apiKey}:${apiSecret}`).toString('base64')}`,
    );
    expect(options.headers['Content-Type']).toBe('application/json');
  });

  test('uses screen_view when mapping.eventType is screen_view', async () => {
    const event = getEvent('page view', {
      timestamp: 1700000200000,
      user: { id: 'u1' },
    });
    const config: Config = {
      settings: {
        apiKey,
        apiSecret,
        userIdentities: { customer_id: 'user.id' },
      },
      mapping: {
        page: { view: { settings: { eventType: 'screen_view' } } },
      } as Rules,
    };
    await pushViaFlow(event, config);

    const parsed = JSON.parse(mockSendServer.mock.calls[0][1] as string);
    expect(parsed.events[0].event_type).toBe('screen_view');
    expect(parsed.events[0].data.screen_name).toBe('page view');
  });

  test('uses commerce_event when mapping.eventType is commerce_event', async () => {
    const event = getEvent('order complete', {
      timestamp: 1700000300000,
      data: { id: 'ORD-1', value: 99.99, currency: 'USD' },
      user: { id: 'u1' },
    });
    const config: Config = {
      settings: {
        apiKey,
        apiSecret,
        userIdentities: { customer_id: 'user.id' },
      },
      mapping: {
        order: {
          complete: {
            settings: {
              eventType: 'commerce_event',
              commerce: {
                map: {
                  currency_code: 'data.currency',
                  product_action: {
                    map: {
                      action: { value: 'purchase' },
                      transaction_id: 'data.id',
                      total_amount: 'data.value',
                    },
                  },
                },
              },
            },
          },
        },
      } as Rules,
    };
    await pushViaFlow(event, config);

    const parsed = JSON.parse(mockSendServer.mock.calls[0][1] as string);
    expect(parsed.events[0].event_type).toBe('commerce_event');
    expect(parsed.events[0].data.currency_code).toBe('USD');
    expect(parsed.events[0].data.product_action).toEqual({
      action: 'purchase',
      transaction_id: 'ORD-1',
      total_amount: 99.99,
    });
  });

  test('customEventType overrides the default category', async () => {
    const event = getEvent('product view', {
      timestamp: 1700000400000,
      user: { id: 'u1' },
    });
    const config: Config = {
      settings: { apiKey, apiSecret },
      mapping: {
        product: {
          view: { settings: { customEventType: 'navigation' } },
        },
      } as Rules,
    };
    await pushViaFlow(event, config);
    const parsed = JSON.parse(mockSendServer.mock.calls[0][1] as string);
    expect(parsed.events[0].data.custom_event_type).toBe('navigation');
  });

  test('uses pod-specific endpoint for eu1', async () => {
    const event = getEvent('product view', { user: { id: 'u1' } });
    await pushWith(event, {
      settings: { apiKey, apiSecret, pod: 'eu1' },
    });
    expect(mockSendServer.mock.calls[0][0]).toBe(
      'https://s2s.eu1.mparticle.com/v2/events',
    );
  });

  test('throws when sendServer rejects', async () => {
    mockSendServer.mockRejectedValue(
      new StepError('HTTP 400', { code: 'transport', status: 400 }),
    );
    const event = getEvent('product view', { user: { id: 'u1' } });
    await expect(
      pushWith(event, { settings: { apiKey, apiSecret } }),
    ).rejects.toMatchObject({ code: 'transport', status: 400 });
  });

  test('rule.name overrides event name for custom_event', async () => {
    const event = getEvent('product view', {
      timestamp: 1700000500000,
      user: { id: 'u1' },
    });
    const config: Config = {
      settings: { apiKey, apiSecret },
      mapping: {
        product: { view: { name: 'ProductViewed' } },
      } as Rules,
    };
    await pushViaFlow(event, config);
    const parsed = JSON.parse(mockSendServer.mock.calls[0][1] as string);
    expect(parsed.events[0].data.event_name).toBe('ProductViewed');
  });

  test('source_request_id defaults to event.id when not set', async () => {
    const event = getEvent('product view', {
      timestamp: 1700000600000,
      user: { id: 'u1' },
    });
    await pushWith(event, { settings: { apiKey, apiSecret } });
    const parsed = JSON.parse(mockSendServer.mock.calls[0][1] as string);
    expect(parsed.source_request_id).toBe(event.id);
  });

  test('drops a user identity mParticle does not define and reports it once', async () => {
    const errors: unknown[] = [];
    // A flow file is not type-checked: its userIdentities can hold any key.
    const userIdentities: Record<string, string> = {
      customer_id: 'user.id',
      customerid: 'user.id',
    };
    const { collector } = await startFlow({
      logger: {
        handler: (level, message, context) => {
          if (level === Logger.Level.ERROR) errors.push([message, context]);
        },
      },
      destinations: {
        mparticle: {
          code: { ...destination, env: testEnv },
          config: { settings: { apiKey, apiSecret, userIdentities } },
        },
      },
    });

    const result = await collector.push(
      getEvent('product view', { user: { id: 'u1' } }),
    );

    expect(result.ok).toBe(true);
    const parsed = JSON.parse(mockSendServer.mock.calls[0][1] as string);
    expect(parsed.user_identities).toEqual({ customer_id: 'u1' });
    expect(errors).toEqual([
      [
        expect.stringContaining(
          'mParticle user identities dropped, not in its identity table: customerid',
        ),
        {
          step: 'destination.mparticle',
          code: 'not-sent',
          event: 'product view',
        },
      ],
    ]);
  });

  test('accepts an mParticle identity type and refuses any other key', () => {
    const parses = (userIdentities: unknown) => [
      schemas.SettingsSchema.safeParse({
        ...examples.minimal.settings,
        userIdentities,
      }).success,
      schemas.MappingSchema.safeParse({ userIdentities }).success,
    ];

    expect([
      parses({ customer_id: 'user.id' }),
      parses({ customer_id: { key: 'user.id' } }),
      parses({ customerid: 'user.id' }),
    ]).toEqual([
      [true, true],
      [true, true],
      [false, false],
    ]);
  });

  test('init fails when apiKey missing', async () => {
    const mockCollector = {} as Collector.Instance;
    await expect(
      destination.init({
        config: {},
        collector: mockCollector,
        env: testEnv,
        logger: createMockLogger(),
        id: 'test-mparticle',
      }),
    ).rejects.toThrow('Config settings apiKey, apiSecret missing');
  });
});

describe('push through a collector', () => {
  const sendServer = jest.fn(examples.env.push.sendServer);
  const UUID = '0b6f6a39-5b0e-4c4b-9d55-2f1b3c4d5e6f';

  beforeEach(() => sendServer.mockClear());

  /** One push: its result, the batch sent and the WARN lines of a code. */
  async function run(
    settings: Partial<Settings>,
    event: WalkerOS.Event,
    options: { mapping?: Rules; ingest?: Record<string, unknown> } = {},
  ) {
    const warns: Array<[string, unknown]> = [];
    const { collector } = await startFlow({
      logger: {
        level: 'WARN',
        handler: (level, message, context) => {
          if (level === Logger.Level.WARN) warns.push([message, context]);
        },
      },
      destinations: {
        mparticle: {
          code: destinationMParticle,
          config: {
            settings: { ...examples.minimal.settings, ...settings },
            mapping: options.mapping,
          },
          env: { ...examples.env.push, sendServer },
        },
      },
    });
    const result = await collector.push(
      event,
      options.ingest
        ? { ingest: { ...createIngest('test'), ...options.ingest } }
        : undefined,
    );
    const body = sendServer.mock.calls[0]?.[1];
    return {
      result,
      batch: body === undefined ? undefined : JSON.parse(String(body)),
      warns: (code: string) =>
        warns.filter(
          ([, context]) => isObject(context) && context.code === code,
        ),
    };
  }

  it.each([
    ['ingest.ip', '203.0.113.1'],
    ['event.user.ip', '198.51.100.7'],
  ])('resolves ip %s against the ingest and the event', async (ip, sent) => {
    const { batch } = await run(
      { ip },
      getEvent('product view', { user: { id: 'u1', ip: '198.51.100.7' } }),
      { ingest: { ip: '203.0.113.1' } },
    );
    expect(batch.ip).toBe(sent);
  });

  it.each<[Partial<Settings>, WalkerOS.User, string | undefined, number]>([
    [{}, { device: 'c00k13' }, 'cc8e2711-8413-234d-4297-ed00a0271136', 0],
    [{}, { device: UUID }, UUID, 0],
    [{ deviceId: 'user.session' }, { session: 's3ss10n' }, 's3ss10n', 1],
    [{ deviceId: false }, { device: 'c00k13' }, undefined, 0],
  ])(
    'settings %j with user %j send mp_deviceid %s and %d WARN',
    async (settings, user, deviceId, warned) => {
      const { batch, warns } = await run(
        settings,
        getEvent('product view', { user }),
      );
      expect(batch.mp_deviceid).toBe(deviceId);
      expect(warns('mapping')).toHaveLength(warned);
    },
  );

  it.each([[{ a: 1 }], [true]])(
    'sends identity %j as it is with one WARN',
    async (value) => {
      const { batch, warns } = await run(
        { userIdentities: { customer_id: 'data.identity' } },
        getEvent('product view', { data: { identity: value } }),
      );
      expect(batch.user_identities).toEqual({ customer_id: value });
      expect(warns('mapping')).toEqual([
        [
          expect.stringContaining(
            'mParticle got mapped values outside its documented type',
          ),
          {
            step: 'destination.mparticle',
            code: 'mapping',
            event: 'product view',
            error: 'userIdentities.customer_id',
          },
        ],
      ]);
    },
  );

  it.each<[string, Partial<Settings>, Rules | undefined]>([
    ['userAttributes', { userAttributes: 'data.id' }, undefined],
    [
      'commerce',
      {},
      {
        product: {
          view: {
            settings: { eventType: 'commerce_event', commerce: 'data.id' },
          },
        },
      },
    ],
  ])(
    'fails a non-object %s with missing-input',
    async (field, settings, mapping) => {
      const { result } = await run(settings, getEvent('product view'), {
        mapping,
      });
      expect(result.failed?.mparticle?.reason).toMatchObject({
        code: 'missing-input',
        message: expect.stringContaining(field),
      });
      expect(sendServer).not.toHaveBeenCalled();
    },
  );

  it.each([
    ['warns for an event older than 30 days and sends it', 1697325200000, 1],
    ['sends an event within 30 days without a WARN', 1700000000000, 0],
  ])('%s', async (_, timestamp, warned) => {
    const now = jest.spyOn(Date, 'now').mockReturnValue(1700003600000);
    try {
      const { result, batch, warns } = await run(
        {},
        getEvent('product view', { timestamp }),
      );
      expect(result.ok).toBe(true);
      expect(batch.events[0].data.timestamp_unixtime_ms).toBe(timestamp);
      expect(warns('outside-window')).toEqual(
        warned
          ? [
              [
                expect.stringMatching(
                  /^mParticle drops events older than 30 days/,
                ),
                {
                  step: 'destination.mparticle',
                  code: 'outside-window',
                  event: 'product view',
                },
              ],
            ]
          : [],
      );
    } finally {
      now.mockRestore();
    }
  });
});
