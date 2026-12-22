import type { WalkerOS, Collector, Mapping } from '@walkeros/core';
import type { Config, Destination, Rules, Settings } from '../types';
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
import { destinationTikTok } from '..';
import { examples, schemas } from '../dev';

const { env } = examples;

describe('Server Destination TikTok', () => {
  let destination: Destination;
  let elb: WalkerOS.Elb;
  const accessToken = 's3cr3t';
  const pixelCode = 'C0ABC123';
  const mockSendServer = jest.fn();

  const testEnv = clone(env.push);
  testEnv.sendServer = mockSendServer;

  beforeEach(async () => {
    jest.clearAllMocks();

    // Reset mockSendServer to default successful response
    mockSendServer.mockResolvedValue({
      data: JSON.stringify({ code: 0, message: 'OK' }),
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
      id: 'test-tiktok',
    })) as Config;
  }

  test('init - missing pixelCode throws', async () => {
    const mockCollector = {} as Collector.Instance;
    await expect(
      destination.init({
        config: { settings: { accessToken } as Settings },
        collector: mockCollector,
        env: testEnv,
        logger: createMockLogger(),
        id: 'test-tiktok',
      }),
    ).rejects.toThrow(
      new StepError('Config settings pixelCode missing', { code: 'config' }),
    );
  });

  test('init - missing accessToken throws', async () => {
    const mockCollector = {} as Collector.Instance;
    await expect(
      destination.init({
        config: {},
        collector: mockCollector,
        env: testEnv,
        logger: createMockLogger(),
        id: 'test-tiktok',
      }),
    ).rejects.toThrow('Config settings accessToken, pixelCode missing');
  });

  test('init - valid settings returns config with defaults', async () => {
    const config = await getConfig({ accessToken, pixelCode });
    expect(config).toEqual(
      expect.objectContaining({
        settings: {
          accessToken,
          pixelCode,
          partner_name: 'walkerOS',
        },
      }),
    );
  });

  test('sends Access-Token header', async () => {
    const event = getEvent();
    const config: Config = {
      settings: { accessToken, pixelCode },
    };

    await destination.push(
      event,
      createMockContext({
        config,
        env: testEnv,
        id: 'test-tiktok',
      }),
    );

    expect(mockSendServer).toHaveBeenCalled();
    const [url, body, options] = mockSendServer.mock.calls[0];
    expect(options).toEqual(
      expect.objectContaining({
        headers: expect.objectContaining({
          'Access-Token': accessToken,
        }),
      }),
    );
    // Token NOT in URL
    expect(url).not.toContain(accessToken);
  });

  test('sends correct URL', async () => {
    const event = getEvent();
    const config: Config = {
      settings: { accessToken, pixelCode },
    };

    await destination.push(
      event,
      createMockContext({
        config,
        env: testEnv,
        id: 'test-tiktok',
      }),
    );

    const [url] = mockSendServer.mock.calls[0];
    expect(url).toBe(
      'https://business-api.tiktok.com/open_api/v1.3/event/track/',
    );
  });

  test('body is the Events API 2.0 format', async () => {
    const event = getEvent();
    const config: Config = {
      settings: { accessToken, pixelCode, partner_name: 'walkerOS' },
    };

    await destination.push(
      event,
      createMockContext({
        config,
        env: testEnv,
        id: 'test-tiktok',
      }),
    );

    const requestBody = JSON.parse(mockSendServer.mock.calls[0][1]);
    expect(requestBody.event_source).toBe('web');
    expect(requestBody.event_source_id).toBe(pixelCode);
    expect(requestBody.partner_name).toBe('walkerOS');
    expect(requestBody.data).toHaveLength(1);
  });

  test('event data has event, event_id, event_time in seconds', async () => {
    const event = getEvent('page view', { timestamp: 1700000900000 });
    const config: Config = {
      settings: { accessToken, pixelCode },
    };

    await destination.push(
      event,
      createMockContext({
        config,
        env: testEnv,
        id: 'test-tiktok',
      }),
    );

    const requestBody = JSON.parse(mockSendServer.mock.calls[0][1]);
    const eventData = requestBody.data[0];
    expect(eventData.event).toBe('page view');
    expect(eventData.event_id).toBe(event.id);
    expect(eventData.event_time).toBe(1700000900);
  });

  test('test_event_code included when set', async () => {
    const event = getEvent();
    const config: Config = {
      settings: { accessToken, pixelCode, test_event_code: 'TEST12345' },
    };

    await destination.push(
      event,
      createMockContext({
        config,
        env: testEnv,
        id: 'test-tiktok',
      }),
    );

    const requestBody = JSON.parse(mockSendServer.mock.calls[0][1]);
    expect(requestBody.test_event_code).toBe('TEST12345');
  });

  test('page.url from event.source.url', async () => {
    const event = getEvent('page view', {
      source: {
        type: 'browser',
        platform: 'web',
        url: 'https://example.com/page',
      },
    });
    const config: Config = {
      settings: { accessToken, pixelCode },
    };

    await destination.push(
      event,
      createMockContext({
        config,
        env: testEnv,
        id: 'test-tiktok',
      }),
    );

    const requestBody = JSON.parse(mockSendServer.mock.calls[0][1]);
    expect(requestBody.data[0].page.url).toBe('https://example.com/page');
  });

  test('user data is hashed', async () => {
    const event = createEvent({
      name: 'form submit',
      user: { email: 'test@example.com' },
    });
    const config: Config = {
      settings: {
        accessToken,
        pixelCode,
        user_data: { email: { key: 'user.email' } },
      },
    };

    await destination.push(
      event,
      createMockContext({
        config,
        env: testEnv,
        id: 'test-tiktok',
      }),
    );

    const requestBody = JSON.parse(mockSendServer.mock.calls[0][1]);
    const userData = requestBody.data[0].user;
    expect(userData.email).toBeDefined();
    // Should be hashed (64 hex chars)
    expect(userData.email).toMatch(/^[a-f0-9]{64}$/);
    expect(userData.email).not.toBe('test@example.com');
  });

  test('drops a user key outside its key table and reports it once at ERROR', async () => {
    const bodies: string[] = [];
    const errors: unknown[][] = [];
    // A flow file is not type-checked: its user_data can hold any key.
    const user_data: Record<string, string> = { em: 'user.email' };
    const { collector } = await startFlow({
      logger: {
        handler: (level, message, context) => {
          if (level === Logger.Level.ERROR) errors.push([message, context]);
        },
      },
      destinations: {
        tiktok: {
          code: destinationTikTok,
          config: {
            settings: {
              accessToken,
              pixelCode,
              user_data,
            },
          },
          env: {
            sendServer: async (_url: string, body: string) => {
              bodies.push(body);
              return { data: { code: 0, message: 'OK' } };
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
    expect(bodies[0]).not.toContain('"em"');
    expect(errors).toEqual([
      [
        expect.stringContaining(
          'TikTok user data keys dropped, not in its key table: em',
        ),
        { step: 'destination.tiktok', code: 'not-sent', event: 'form submit' },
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
      parses({ email: { key: 'user.email' } }),
      parses({ email: { set: ['user.email'] } }),
      parses({ em: 'user.email' }),
    ]).toEqual([true, true, false]);
  });

  test('environment customization', async () => {
    const customSendServer = jest.fn();
    customSendServer.mockResolvedValue({
      data: JSON.stringify({ code: 0, message: 'OK' }),
    });

    const customEnv = { sendServer: customSendServer };
    const event = getEvent();
    const config: Config = {
      settings: { accessToken, pixelCode },
    };

    await destination.push(
      event,
      createMockContext({
        config,
        env: customEnv,
        id: 'test-tiktok',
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
      settings: { accessToken, pixelCode },
    };

    await expect(
      destination.push(
        event,
        createMockContext({
          config,
          env: testEnv,
          id: 'test-tiktok',
        }),
      ),
    ).rejects.toThrow();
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
          config: { settings: { accessToken, pixelCode } },
          env: testEnv,
          ingest,
        }),
      );
      expect(sent().data[0].user?.ip).toBe('203.0.113.7');
      expect(sent().data[0].user?.user_agent).toBeDefined();
    });

    test('falls back to event.user.ip and userAgent', async () => {
      await destination.push(
        getEvent('entity action', {
          user: { id: 'us3r', ip: '198.51.100.2', userAgent: 'UA2' },
        }),
        createMockContext({
          config: { settings: { accessToken, pixelCode } },
          env: testEnv,
        }),
      );
      expect(sent().data[0].user?.ip).toBe('198.51.100.2');
      expect(sent().data[0].user?.user_agent).toBeDefined();
    });

    test('sends neither when disabled with false', async () => {
      await destination.push(
        getEvent(),
        createMockContext({
          config: {
            settings: { accessToken, pixelCode, ip: false, userAgent: false },
          },
          env: testEnv,
          ingest,
        }),
      );
      expect(sent().data[0].user?.ip).toBeUndefined();
      expect(sent().data[0].user?.user_agent).toBeUndefined();
    });

    test('lets an explicit ip setting win over the default', async () => {
      await destination.push(
        getEvent(),
        createMockContext({
          config: {
            settings: { accessToken, pixelCode, ip: { value: '10.0.0.1' } },
          },
          env: testEnv,
          ingest,
        }),
      );
      expect(sent().data[0].user?.ip).toBe('10.0.0.1');
    });

    test('lets an explicitly mapped value win', async () => {
      await destination.push(
        getEvent(),
        createMockContext({
          config: { settings: { accessToken, pixelCode } },
          rule: {
            data: {
              map: { user_data: { map: { ip: { value: '10.0.0.1' } } } },
            },
          },
          data: { user_data: { ip: '10.0.0.1' } },
          env: testEnv,
          ingest,
        }),
      );
      expect(sent().data[0].user?.ip).toBe('10.0.0.1');
    });
  });
});

describe('TikTok user_data order and rule data', () => {
  const settings: Settings = { accessToken: 's3cr3t', pixelCode: 'C0ABC123' };

  /** One product view through a real collector: the calls sent and the ERROR lines. */
  async function push(config: Config) {
    const calls: [string, string][] = [];
    const errors: unknown[] = [];
    const { collector } = await startFlow({
      logger: {
        handler: (level, message, context) => {
          if (level === Logger.Level.ERROR) errors.push([message, context]);
        },
      },
      destinations: {
        tiktok: {
          code: destinationTikTok,
          config,
          env: {
            sendServer: async (url: string, body: string) => {
              calls.push([url, body]);
              return { data: { code: 0, message: 'OK' } };
            },
          },
        },
      },
    });
    const result = await collector.push(getEvent('product view'));
    await collector.command('shutdown');
    expect(result.ok).toBe(true);
    expect(calls).toHaveLength(1);
    return { calls, errors };
  }

  const ttp = (value: Mapping.Value): Mapping.Value => ({
    map: { user_data: { map: { ttp: value } } },
  });

  it.each([
    ['settings alone', undefined, undefined, 's'],
    ['config.data over settings', 'c', undefined, 'c'],
    ['the rule over config.data', 'c', 'r', 'r'],
  ])('user_data merge order: %s', async (_, configValue, ruleValue, sent) => {
    let runs = 0;
    const { calls } = await push({
      settings: { ...settings, user_data: { ttp: { value: 's' } } },
      data: configValue
        ? ttp({
            fn: () => {
              runs += 1;
              return configValue;
            },
          })
        : undefined,
      mapping: {
        product: {
          view: ruleValue ? { data: ttp({ value: ruleValue }) } : {},
        },
      },
    });

    expect(JSON.parse(calls[0][1]).data[0].user.ttp).toBe(sent);
    // config.data is resolved once, by the collector
    expect(runs).toBe(configValue ? 1 : 0);
  });

  it('reports a rule data that is not an object once and sends the event without it', async () => {
    const sent = await push({
      settings,
      mapping: { product: { view: { data: 'data.id' } } },
    });
    const plain = await push({ settings, mapping: { product: { view: {} } } });

    expect(sent.calls).toEqual(plain.calls);
    expect(sent.errors).toEqual([
      [
        'Mapped data is not an object and is not sent',
        expect.objectContaining({ code: 'not-sent' }),
      ],
    ]);
  });
});

describe('TikTok event root', () => {
  /** One product view through a real collector: the result, the events sent and the WARN and ERROR lines. */
  async function push(
    map: Mapping.Map,
    source: WalkerOS.DeepPartialEvent['source'] = {
      type: 'express',
      platform: 'server',
    },
    user: WalkerOS.User = {},
  ) {
    const events: unknown[] = [];
    const lines: unknown[] = [];
    const { collector } = await startFlow({
      logger: {
        level: Logger.Level.WARN,
        handler: (level, message, context) =>
          lines.push([level, message, context]),
      },
      destinations: {
        tiktok: {
          code: destinationTikTok,
          config: {
            settings: { accessToken: 's3cr3t', pixelCode: 'C0ABC123' },
            mapping: { product: { view: { data: { map } } } },
          },
          env: {
            sendServer: async (_url: string, body: string) => {
              events.push(JSON.parse(body).data[0]);
              return { data: { code: 0, message: 'OK' } };
            },
          },
        },
      },
    });
    const result = await collector.push(
      getEvent('product view', { id: 'ev3nt', source, user }),
    );
    await collector.command('shutdown');
    return { result, events, lines };
  }

  it('sends root fields of another type as mapped with one WARN line', async () => {
    const { result, events, lines } = await push({
      event_time: { value: '1700000900' },
      event_id: { value: true },
      page: { value: 'https://shop.example.com/b' },
      ad: { value: 'cmp_1' },
    });

    expect(result.ok).toBe(true);
    expect(events).toEqual([
      expect.objectContaining({
        event_time: '1700000900',
        event_id: true,
        page: 'https://shop.example.com/b',
        ad: 'cmp_1',
        properties: {},
      }),
    ]);
    expect(lines).toEqual([
      [
        Logger.Level.WARN,
        expect.stringContaining(
          'TikTok sent as mapped: event_time (not an integer), event_id (not text), page (not an object), ad (not an object)',
        ),
        { step: 'destination.tiktok', code: 'mapping', event: 'product view' },
      ],
    ]);
  });

  const url = 'https://shop.example.com/a';
  const referrer = 'https://shop.example.com/';
  it.each<[string, Mapping.Map, WalkerOS.DeepPartialEvent['source'], object]>([
    [
      'the mapped page over the source',
      { page: { map: { url: { value: `${url}?b` } } } },
      { type: 'browser', url, referrer },
      { page: { url: `${url}?b`, referrer } },
    ],
    [
      'no page for a source with a referrer only',
      {},
      { type: 'browser', referrer },
      {},
    ],
    [
      'no page when the mapped URL is missing',
      { page: { map: { url: 'data.url' } } },
      { type: 'express' },
      {},
    ],
    [
      'the walkerOS id when the mapped event_id is empty',
      { event_id: { value: '' } },
      { type: 'express' },
      {},
    ],
    [
      'limited_data_use false',
      { limited_data_use: { value: false } },
      { type: 'express' },
      { limited_data_use: false },
    ],
  ])('sends %s', async (_, map, source, expected) => {
    const { events, lines } = await push(map, source);
    expect(events).toEqual([
      {
        event: 'product view',
        event_time: 1700000000,
        event_id: 'ev3nt',
        properties: {},
        ...expected,
      },
    ]);
    expect(lines).toEqual([]);
  });

  it.each<[string, Mapping.Map, WalkerOS.User, boolean]>([
    ['no IP', {}, {}, true],
    ['the default IP', {}, { ip: '198.51.100.2' }, false],
    [
      'an IP behind a denied consent gate',
      {
        user_data: {
          map: { ip: { key: 'user.ip', consent: { marketing: true } } },
        },
      },
      { ip: '198.51.100.2' },
      true,
    ],
  ])(
    'names a limited_data_use without the IP it needs in one ERROR line (%s)',
    async (_, map, user, named) => {
      const { events, lines } = await push(
        { limited_data_use: { value: true }, ...map },
        undefined,
        user,
      );

      expect(events).toEqual([
        expect.objectContaining({ limited_data_use: true }),
      ]);
      expect(lines).toEqual(
        named
          ? [
              [
                Logger.Level.ERROR,
                // No failure counter: the event is sent
                'TikTok limited_data_use does not apply: the event has no ip',
                expect.objectContaining({ code: 'not-sent' }),
              ],
            ]
          : [],
      );
    },
  );

  it('names a left-out user key and a limited_data_use without an IP in one ERROR line', async () => {
    const { lines } = await push({
      limited_data_use: { value: true },
      user_data: { map: { em: { value: 'person@example.com' } } },
    });

    expect(lines).toEqual([
      [
        Logger.Level.ERROR,
        'TikTok user data keys dropped, not in its key table: em. TikTok limited_data_use does not apply: the event has no ip',
        expect.objectContaining({ code: 'not-sent' }),
      ],
    ]);
  });

  it('fails a limited_data_use that is not true or false before the send', async () => {
    const { result, events } = await push({
      limited_data_use: { value: 'yes' },
    });

    expect(events).toEqual([]);
    expect(result.failed?.tiktok?.reason).toEqual(
      expect.objectContaining({
        code: 'mapping',
        retryable: false,
        message: expect.stringContaining('limited_data_use'),
      }),
    );
    expect(result.failed?.tiktok?.reason?.message).not.toContain('yes');
  });
});
