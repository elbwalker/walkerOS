import type { WalkerOS, Collector, Mapping } from '@walkeros/core';
import type { Config, Destination, Rule, Settings } from '../types';
import {
  clone,
  createEvent,
  createIngest,
  createMockContext,
  createMockLogger,
  getEvent,
  Logger,
  StepError,
} from '@walkeros/core';
import { startFlow } from '@walkeros/collector';
import { destinationSnapchat } from '..';
import { examples, schemas } from '../dev';

const { env } = examples;

describe('Server Destination Snapchat', () => {
  let destination: Destination;
  let elb: WalkerOS.Elb;
  const accessToken = 's3cr3t';
  const pixelId = 'PIX-ABC-123';
  const mockSendServer = jest.fn();

  const testEnv = clone(env.push);
  testEnv.sendServer = mockSendServer;

  beforeEach(async () => {
    jest.clearAllMocks();

    mockSendServer.mockResolvedValue({
      data: JSON.stringify({ status: 'OK', request_id: 'req-1' }),
    });

    destination = jest.requireActual('../').default;

    ({ elb } = await startFlow());
  });

  async function getConfig(settings: Partial<Settings> = {}) {
    const mockCollector = {} as Collector.Instance;
    return (await destination.init({
      config: { settings: settings as Settings },
      collector: mockCollector,
      env: testEnv,
      logger: createMockLogger(),
      id: 'test-snapchat',
    })) as Config;
  }

  test('init - missing accessToken throws', async () => {
    const mockCollector = {} as Collector.Instance;
    await expect(
      destination.init({
        config: {},
        collector: mockCollector,
        env: testEnv,
        logger: createMockLogger(),
        id: 'test-snapchat',
      }),
    ).rejects.toThrow('Config settings accessToken, pixelId missing');
  });

  test('init - missing pixelId throws', async () => {
    const mockCollector = {} as Collector.Instance;
    await expect(
      destination.init({
        config: { settings: { accessToken } as Settings },
        collector: mockCollector,
        env: testEnv,
        logger: createMockLogger(),
        id: 'test-snapchat',
      }),
    ).rejects.toThrow('Config settings pixelId missing');
  });

  test('init - valid settings returns config with defaults', async () => {
    const config = await getConfig({ accessToken, pixelId });
    expect(config).toEqual(
      expect.objectContaining({
        settings: {
          accessToken,
          pixelId,
          action_source: 'WEB',
          url: 'https://tr.snapchat.com/v3/',
        },
      }),
    );
  });

  test('sends correct URL with access_token query param', async () => {
    const event = getEvent();
    const config: Config = {
      settings: { accessToken, pixelId },
    };

    await destination.push(
      event,
      createMockContext({
        config,
        env: testEnv,
        id: 'test-snapchat',
      }),
    );

    expect(mockSendServer).toHaveBeenCalled();
    const [url, , options] = mockSendServer.mock.calls[0];
    expect(url).toBe(
      `https://tr.snapchat.com/v3/${pixelId}/events?access_token=${accessToken}`,
    );
    // Token MUST be in URL (query param), not headers
    expect(url).toContain(accessToken);
    expect(options?.headers).toBeUndefined();
  });

  test('body includes data array with single event', async () => {
    const event = getEvent();
    const config: Config = {
      settings: { accessToken, pixelId },
    };

    await destination.push(
      event,
      createMockContext({
        config,
        env: testEnv,
        id: 'test-snapchat',
      }),
    );

    const body = JSON.parse(mockSendServer.mock.calls[0][1]);
    expect(body.data).toHaveLength(1);
  });

  test('event has event_name, event_time (unix seconds int), action_source WEB, event_source_url, event_id', async () => {
    const event = getEvent('page view', {
      timestamp: 1700000900000,
      source: {
        type: 'browser',
        platform: 'web',
        url: 'https://example.com/page',
      },
    });
    const config: Config = {
      settings: { accessToken, pixelId },
    };

    await destination.push(
      event,
      createMockContext({
        config,
        env: testEnv,
        id: 'test-snapchat',
      }),
    );

    const body = JSON.parse(mockSendServer.mock.calls[0][1]);
    const snap = body.data[0];
    expect(snap.event_name).toBe('page view');
    expect(snap.event_time).toBe(1700000900);
    expect(Number.isInteger(snap.event_time)).toBe(true);
    expect(snap.action_source).toBe('WEB');
    expect(snap.event_source_url).toBe('https://example.com/page');
    expect(snap.event_id).toBe(event.id);
  });

  test('properties go into custom_data (not flat on event root)', async () => {
    const dest = jest.requireActual('../').default;
    const event = getEvent('order complete', {
      timestamp: 1700000900000,
      data: { id: 'ORD-1', value: 100, currency: 'EUR' },
      source: {
        type: 'browser',
        platform: 'web',
        url: 'https://example.com/checkout',
      },
    });

    elb('walker destination', {
      code: { ...dest, env: testEnv },
      config: {
        settings: { accessToken, pixelId },
        mapping: {
          order: {
            complete: {
              name: 'PURCHASE',
              data: {
                map: {
                  custom_data: {
                    map: {
                      value: 'data.value',
                      currency: 'data.currency',
                      order_id: 'data.id',
                    },
                  },
                },
              },
            },
          },
        },
      },
    });

    await elb(event);

    const body = JSON.parse(mockSendServer.mock.calls[0][1]);
    const snap = body.data[0];
    expect(snap.custom_data).toEqual({
      value: 100,
      currency: 'EUR',
      order_id: 'ORD-1',
    });
    // Properties should NOT be flat on event root
    expect((snap as Record<string, unknown>).value).toBeUndefined();
    expect((snap as Record<string, unknown>).currency).toBeUndefined();
  });

  test('user_data present as empty object when no identity set', async () => {
    const event = getEvent();
    const config: Config = {
      settings: { accessToken, pixelId },
    };

    await destination.push(
      event,
      createMockContext({
        config,
        env: testEnv,
        id: 'test-snapchat',
      }),
    );

    const body = JSON.parse(mockSendServer.mock.calls[0][1]);
    const snap = body.data[0];
    expect(snap.user_data).toBeDefined();
    expect(snap.user_data).toEqual({});
  });

  test('testMode swaps endpoint to /events/validate', async () => {
    const event = getEvent();
    const config: Config = {
      settings: { accessToken, pixelId, testMode: true },
    };

    await destination.push(
      event,
      createMockContext({
        config,
        env: testEnv,
        id: 'test-snapchat',
      }),
    );

    const [url] = mockSendServer.mock.calls[0];
    expect(url).toBe(
      `https://tr.snapchat.com/v3/${pixelId}/events/validate?access_token=${accessToken}`,
    );
  });

  test('user_data mapping resolves from settings', async () => {
    const event = createEvent({
      name: 'form submit',
      user: { email: 'u@example.com', id: 'user-123' },
    });
    const config: Config = {
      settings: {
        accessToken,
        pixelId,
        user_data: { em: 'user.email', external_id: 'user.id' },
      },
    };

    await destination.push(
      event,
      createMockContext({
        config,
        env: testEnv,
        id: 'test-snapchat',
      }),
    );

    const body = JSON.parse(mockSendServer.mock.calls[0][1]);
    const userData = body.data[0].user_data;
    expect(userData.external_id).toMatch(/^[a-f0-9]{64}$/);
  });

  test('drops a user key outside its key table and reports it once at ERROR', async () => {
    const bodies: string[] = [];
    const errors: unknown[][] = [];
    // A flow file is not type-checked: its user_data can hold any key.
    const user_data: Record<string, string> = { email: 'user.email' };
    const { collector } = await startFlow({
      logger: {
        handler: (level, message, context) => {
          if (level === Logger.Level.ERROR) errors.push([message, context]);
        },
      },
      destinations: {
        snapchat: {
          code: destinationSnapchat,
          config: { settings: { accessToken, pixelId, user_data } },
          env: {
            sendServer: async (_url: string, body: string) => {
              bodies.push(body);
              return { data: { status: 'OK' } };
            },
          },
        },
      },
    });

    const result = await collector.push(
      createEvent({
        name: 'form submit',
        user: { email: 'person@example.com' },
      }),
    );

    expect(result.ok).toBe(true);
    expect(bodies).toHaveLength(1);
    expect(bodies[0]).not.toContain('person@example.com');
    expect(bodies[0]).not.toContain('"email"');
    expect(errors).toEqual([
      [
        expect.stringContaining(
          'Snapchat user data keys dropped, not in its key table: email',
        ),
        {
          step: 'destination.snapchat',
          code: 'not-sent',
          event: 'form submit',
        },
      ],
    ]);
  });

  test('accepts a mapping object or a set array as a user_data value and refuses an unknown key', () => {
    const parses = (user_data: unknown) =>
      schemas.SettingsSchema.safeParse({
        ...examples.minimal.settings,
        user_data,
      }).success;

    expect([
      parses({ em: { key: 'user.email' } }),
      parses({ em: { set: ['user.email'] } }),
      parses({ email: 'user.email' }),
    ]).toEqual([true, true, false]);
  });

  test('environment customization', async () => {
    const customSendServer = jest.fn();
    customSendServer.mockResolvedValue({
      data: JSON.stringify({ status: 'OK' }),
    });

    const customEnv = { sendServer: customSendServer };
    const event = getEvent();
    const config: Config = {
      settings: { accessToken, pixelId },
    };

    await destination.push(
      event,
      createMockContext({
        config,
        env: customEnv,
        id: 'test-snapchat',
      }),
    );

    expect(customSendServer).toHaveBeenCalled();
    expect(mockSendServer).not.toHaveBeenCalled();
  });

  test('error response throws', async () => {
    mockSendServer.mockRejectedValue(
      new StepError('HTTP 401', { code: 'transport', status: 401 }),
    );

    const event = getEvent();
    const config: Config = {
      settings: { accessToken, pixelId },
    };

    await expect(
      destination.push(
        event,
        createMockContext({
          config,
          env: testEnv,
          id: 'test-snapchat',
        }),
      ),
    ).rejects.toThrow();
  });

  test('integration - init + push via startFlow', async () => {
    const dest = jest.requireActual('../').default;
    const event = getEvent('page view', {
      timestamp: 1700000900000,
      source: {
        type: 'browser',
        platform: 'web',
        url: 'https://example.com/home',
      },
    });

    elb('walker destination', {
      code: { ...dest, env: testEnv },
      config: {
        settings: { accessToken, pixelId },
      },
    });

    await elb(event);

    expect(mockSendServer).toHaveBeenCalledTimes(1);
    const [url, bodyStr] = mockSendServer.mock.calls[0];
    expect(url).toBe(
      `https://tr.snapchat.com/v3/${pixelId}/events?access_token=${accessToken}`,
    );
    const body = JSON.parse(bodyStr);
    expect(body.data[0].event_name).toBe('page view');
    expect(body.data[0].event_source_url).toBe('https://example.com/home');
  });

  it.each<[string, () => Promise<{ data: unknown }>]>([
    ['resolving', async () => ({ data: { status: 'VALID' } })],
    [
      'rejecting',
      async () => {
        throw new StepError('HTTP 401', { code: 'transport', status: 401 });
      },
    ],
  ])('writes no access token to a log line (%s)', async (_, answer) => {
    const lines: unknown[] = [];
    const urls: string[] = [];
    const { collector } = await startFlow({
      logger: {
        level: 'DEBUG',
        handler: (level, message, context) =>
          lines.push([level, message, context]),
      },
      destinations: {
        snapchat: {
          code: destinationSnapchat,
          config: {
            settings: { accessToken: 's3cr3t', pixelId: 'p1x3l1d' },
            mapping: { page: { view: { name: 'PAGE_VIEW' } } },
          },
          env: {
            sendServer: async (url: string) => {
              urls.push(url);
              return answer();
            },
          },
        },
      },
    });

    await collector.push(getEvent('page view'));

    expect(JSON.stringify(lines)).not.toContain('s3cr3t');
    expect(lines).toContainEqual([
      Logger.Level.DEBUG,
      'Calling Snapchat Conversions API',
      expect.objectContaining({
        endpoint: 'https://tr.snapchat.com/v3/p1x3l1d/events',
      }),
    ]);
    expect(urls).toEqual([
      'https://tr.snapchat.com/v3/p1x3l1d/events?access_token=s3cr3t',
    ]);
  });

  describe('event root fields from the mapping', () => {
    /** One order through a real collector under the rule PURCHASE. */
    async function push(map: Mapping.Map, settings: Partial<Settings> = {}) {
      const sendServer = jest.fn(env.push.sendServer);
      const { collector } = await startFlow({
        destinations: {
          snapchat: {
            code: destinationSnapchat,
            config: {
              settings: { accessToken, pixelId, ...settings },
              mapping: {
                order: { complete: { name: 'PURCHASE', data: { map } } },
              },
            },
            env: { sendServer },
          },
        },
      });
      const result = await collector.push(
        getEvent('order complete', {
          source: { type: 'browser', platform: 'web', url: 'https://x.test/' },
        }),
      );
      return { result, sendServer };
    }

    it.each<[string, Partial<Settings>, Mapping.Map, Record<string, unknown>]>([
      [
        'web',
        {},
        {
          event_id: 'data.id',
          integration: { value: 'walkeros' },
          value: 'data.value',
        },
        {
          event_id: '0rd3r1d',
          integration: 'walkeros',
          custom_data: { value: 462 },
        },
      ],
      [
        'app',
        { action_source: 'MOBILE_APP' },
        {
          app_data: {
            map: { advertiser_tracking_enabled: { value: 1 } },
          },
        },
        {
          action_source: 'MOBILE_APP',
          app_data: { advertiser_tracking_enabled: 1 },
          custom_data: {},
        },
      ],
    ])(
      'sends mapped root fields at the event root (%s)',
      async (_, settings, map, expected) => {
        const { result, sendServer } = await push(map, settings);

        expect(result.ok).toBe(true);
        const [sent] = JSON.parse(String(sendServer.mock.calls[0][1])).data;
        expect(sent).toMatchObject(expected);
        expect(sent.custom_data).toEqual(expected.custom_data);
        expect('event_source_url' in sent).toBe(
          settings.action_source === undefined,
        );
      },
    );

    it('fails a data_processing_options that is not a list before the send', async () => {
      const { result, sendServer } = await push({
        data_processing_options: { value: 'LMU' },
      });

      expect(sendServer).not.toHaveBeenCalled();
      const reason = result.failed?.snapchat?.reason;
      expect(reason).toMatchObject({ code: 'mapping', retryable: false });
      expect(reason?.message).toContain('data_processing_options');
      expect(reason?.message).not.toContain('LMU');
    });
  });

  describe('client IP and user agent auto-fill', () => {
    const ingest = {
      ...createIngest('test'),
      ip: '203.0.113.7',
      userAgent: 'Mozilla/5.0 test',
    };
    const sent = () => JSON.parse(mockSendServer.mock.calls[0][1]);

    test('fills client IP and user agent from ingest by default', async () => {
      await destination.push(
        getEvent(),
        createMockContext({
          config: { settings: { accessToken, pixelId } },
          env: testEnv,
          ingest,
        }),
      );
      expect(sent().data[0].user_data.client_ip_address).toBe('203.0.113.7');
      expect(sent().data[0].user_data.client_user_agent).toBeDefined();
    });

    test('falls back to event.user.ip and userAgent', async () => {
      await destination.push(
        getEvent('entity action', {
          user: { id: 'us3r', ip: '198.51.100.2', userAgent: 'UA2' },
        }),
        createMockContext({
          config: { settings: { accessToken, pixelId } },
          env: testEnv,
        }),
      );
      expect(sent().data[0].user_data.client_ip_address).toBe('198.51.100.2');
      expect(sent().data[0].user_data.client_user_agent).toBeDefined();
    });

    test('sends neither when disabled with false', async () => {
      await destination.push(
        getEvent(),
        createMockContext({
          config: {
            settings: { accessToken, pixelId, ip: false, userAgent: false },
          },
          env: testEnv,
          ingest,
        }),
      );
      expect(sent().data[0].user_data.client_ip_address).toBeUndefined();
      expect(sent().data[0].user_data.client_user_agent).toBeUndefined();
    });

    test('lets an explicitly mapped value win', async () => {
      await destination.push(
        getEvent(),
        createMockContext({
          config: {
            settings: { accessToken, pixelId },
            data: { map: {} },
          },
          data: { user_data: { client_ip_address: '10.0.0.1' } },
          env: testEnv,
          ingest,
        }),
      );
      expect(sent().data[0].user_data.client_ip_address).toBe('10.0.0.1');
    });
  });
});

describe('Snapchat add to cart example', () => {
  it.each<[string, WalkerOS.Properties, number | undefined]>([
    ['numbers', { price: 420, quantity: 2 }, 840],
    ['strings', { price: '420', quantity: '2' }, 840],
    ['no quantity', { price: '420' }, 420],
    ['a price of zero', { price: 0, quantity: 2 }, 0],
    ['no price', { quantity: 2 }, undefined],
    ['an empty price', { price: '', quantity: 2 }, undefined],
    ['a price that is no number', { price: 'n/a', quantity: 2 }, undefined],
  ])('multiplies price and quantity: %s', async (_, data, value) => {
    const bodies: string[] = [];
    const rule = examples.step.addToCart.mapping as Rule;
    const { collector } = await startFlow({
      destinations: {
        snapchat: {
          code: destinationSnapchat,
          config: {
            settings: { accessToken: 's3cr3t', pixelId: 'p1x3l1d' },
            mapping: { product: { add: rule } },
          },
          env: {
            sendServer: async (_url: string, body: string) => {
              bodies.push(body);
              return { data: {} };
            },
          },
        },
      },
    });
    await collector.push(getEvent('product add', { data }));
    expect(JSON.parse(bodies[0]).data[0].custom_data.value).toBe(value);
  });
});
