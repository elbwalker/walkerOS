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
import { destinationTwitter } from '..';
import { examples, schemas } from '../dev';

const { env } = examples;

describe('Server Destination Twitter', () => {
  let destination: Destination;
  let elb: WalkerOS.Elb;
  const pixelId = 'o8z6j';
  const eventId = 'tw-o8z6j-o8z21';
  const consumerKey = 'consumer-key';
  const consumerSecret = 'consumer-secret';
  const accessToken = 'access-token';
  const accessTokenSecret = 'access-token-secret';
  const mockSendServer = jest.fn();

  const baseSettings: Settings = {
    pixelId,
    eventId,
    consumerKey,
    consumerSecret,
    accessToken,
    accessTokenSecret,
    apiVersion: '12',
  };

  const testEnv = clone(env.push);
  testEnv.sendServer = mockSendServer;

  beforeEach(async () => {
    jest.clearAllMocks();

    mockSendServer.mockResolvedValue({
      data: { request_id: 'mock-request-id' },
    });

    destination = jest.requireActual('../').default;

    ({ elb } = await startFlow());
  });

  async function initConfig(settings: Partial<Settings> = {}) {
    const mockCollector = {} as Collector.Instance;
    return (await destination.init({
      config: { settings: settings as Settings },
      collector: mockCollector,
      env: testEnv,
      logger: createMockLogger(),
      id: 'test-twitter',
    })) as Config;
  }

  test('init - missing pixelId throws', async () => {
    await expect(
      initConfig({
        eventId,
        consumerKey,
        consumerSecret,
        accessToken,
        accessTokenSecret,
      }),
    ).rejects.toThrow('Config settings pixelId missing');
  });

  test('init - missing eventId throws', async () => {
    await expect(
      initConfig({
        pixelId,
        consumerKey,
        consumerSecret,
        accessToken,
        accessTokenSecret,
      }),
    ).rejects.toThrow('Config settings eventId missing');
  });

  test('init - missing consumerKey throws', async () => {
    await expect(
      initConfig({
        pixelId,
        eventId,
        consumerSecret,
        accessToken,
        accessTokenSecret,
      }),
    ).rejects.toThrow('Config settings consumerKey missing');
  });

  test('init - missing consumerSecret throws', async () => {
    await expect(
      initConfig({
        pixelId,
        eventId,
        consumerKey,
        accessToken,
        accessTokenSecret,
      }),
    ).rejects.toThrow('Config settings consumerSecret missing');
  });

  test('init - missing accessToken throws', async () => {
    await expect(
      initConfig({
        pixelId,
        eventId,
        consumerKey,
        consumerSecret,
        accessTokenSecret,
      }),
    ).rejects.toThrow('Config settings accessToken missing');
  });

  test('init - missing accessTokenSecret throws', async () => {
    await expect(
      initConfig({
        pixelId,
        eventId,
        consumerKey,
        consumerSecret,
        accessToken,
      }),
    ).rejects.toThrow('Config settings accessTokenSecret missing');
  });

  test('init - valid config returns correctly', async () => {
    const config = await initConfig(baseSettings);
    expect(config).toEqual(
      expect.objectContaining({
        settings: {
          pixelId,
          eventId,
          consumerKey,
          consumerSecret,
          accessToken,
          accessTokenSecret,
          apiVersion: '12',
        },
      }),
    );
  });

  test('init - default apiVersion is 12', async () => {
    const config = await initConfig({
      pixelId,
      eventId,
      consumerKey,
      consumerSecret,
      accessToken,
      accessTokenSecret,
    });
    expect(config.settings.apiVersion).toBe('12');
  });

  test('init - custom apiVersion preserved', async () => {
    const config = await initConfig({ ...baseSettings, apiVersion: '13' });
    expect(config.settings.apiVersion).toBe('13');
  });

  test('environment customization', async () => {
    const customSendServer = jest.fn();
    customSendServer.mockResolvedValue({ data: {} });

    const customEnv = { sendServer: customSendServer };
    const event = createEvent({
      name: 'form submit',
      user: { email: 'test@test.com' },
    });
    const config: Config = { settings: baseSettings };

    await destination.push(
      event,
      createMockContext({
        config,
        env: customEnv,
        id: 'test-twitter',
      }),
    );

    expect(customSendServer).toHaveBeenCalled();
    expect(mockSendServer).not.toHaveBeenCalled();
  });

  test('error handling - non-ok response triggers throw', async () => {
    mockSendServer.mockRejectedValue(
      new StepError('HTTP 401', { code: 'transport', status: 401 }),
    );

    const event = createEvent({
      name: 'form submit',
      user: { email: 'test@test.com' },
    });
    const config: Config = { settings: baseSettings };

    await expect(
      destination.push(
        event,
        createMockContext({
          config,
          env: testEnv,
          id: 'test-twitter',
        }),
      ),
    ).rejects.toThrow();
  });

  test('OAuth Authorization header is present and well-formed', async () => {
    const event = createEvent({
      name: 'form submit',
      user: { email: 'test@test.com' },
    });
    const config: Config = { settings: baseSettings };

    await destination.push(
      event,
      createMockContext({ config, env: testEnv, id: 'test-twitter' }),
    );

    expect(mockSendServer).toHaveBeenCalled();
    const options = mockSendServer.mock.calls[0][2];
    const authHeader = options.headers.Authorization;
    expect(typeof authHeader).toBe('string');
    expect(authHeader.startsWith('OAuth ')).toBe(true);
    expect(authHeader).toContain('oauth_consumer_key');
    expect(authHeader).toContain('oauth_signature');
    expect(authHeader).toContain('oauth_token');
    expect(options.headers['Content-Type']).toBe('application/json');
  });

  test('endpoint uses default URL with apiVersion and pixelId', async () => {
    const event = createEvent({
      name: 'form submit',
      user: { email: 'test@test.com' },
    });
    const config: Config = { settings: baseSettings };

    await destination.push(
      event,
      createMockContext({ config, env: testEnv, id: 'test-twitter' }),
    );

    const calledUrl = mockSendServer.mock.calls[0][0];
    expect(calledUrl).toBe(
      `https://ads-api.x.com/12/measurement/conversions/${pixelId}`,
    );
  });

  test('endpoint uses custom URL override', async () => {
    const event = createEvent({
      name: 'form submit',
      user: { email: 'test@test.com' },
    });
    const config: Config = {
      settings: { ...baseSettings, url: 'https://custom.example.com/' },
    };

    await destination.push(
      event,
      createMockContext({ config, env: testEnv, id: 'test-twitter' }),
    );

    const calledUrl = mockSendServer.mock.calls[0][0];
    expect(calledUrl).toBe(
      `https://custom.example.com/12/measurement/conversions/${pixelId}`,
    );
  });

  test('twclid passthrough - not hashed', async () => {
    const event = createEvent({
      name: 'form submit',
      user: { email: 'test@test.com' },
      context: { twclid: ['raw-twclid-value', 0] },
    });
    const config: Config = {
      settings: {
        ...baseSettings,
        user_data: { twclid: 'context.twclid' },
      },
    };

    await destination.push(
      event,
      createMockContext({ config, env: testEnv, id: 'test-twitter' }),
    );

    const requestBody = JSON.parse(mockSendServer.mock.calls[0][1]);
    const identifiers = requestBody.conversions[0].identifiers;
    const twclidId = identifiers.find(
      (id: Record<string, string>) => 'twclid' in id,
    );
    expect(twclidId).toEqual({ twclid: 'raw-twclid-value' });
  });

  test('no primary identifier - event fails with missing-input', async () => {
    const event = createEvent({
      name: 'form submit',
      user: { id: 'user-123' },
    });
    const config: Config = { settings: baseSettings };

    await expect(
      destination.push(
        event,
        createMockContext({ config, env: testEnv, id: 'test-twitter' }),
      ),
    ).rejects.toMatchObject({ code: 'missing-input' });

    expect(mockSendServer).not.toHaveBeenCalled();
  });

  test('conversion_time is ISO 8601 format', async () => {
    const event = createEvent({
      name: 'form submit',
      timestamp: 1700000900000,
      user: { email: 'test@test.com' },
    });
    const config: Config = { settings: baseSettings };

    await destination.push(
      event,
      createMockContext({ config, env: testEnv, id: 'test-twitter' }),
    );

    const requestBody = JSON.parse(mockSendServer.mock.calls[0][1]);
    expect(requestBody.conversions[0].conversion_time).toBe(
      '2023-11-14T22:28:20.000Z',
    );
  });

  test('conversion_id equals event.id', async () => {
    const event = createEvent({
      name: 'form submit',
      user: { email: 'test@test.com' },
    });
    const config: Config = { settings: baseSettings };

    await destination.push(
      event,
      createMockContext({ config, env: testEnv, id: 'test-twitter' }),
    );

    const requestBody = JSON.parse(mockSendServer.mock.calls[0][1]);
    expect(requestBody.conversions[0].conversion_id).toBe(event.id);
  });

  test('value is cast to string in payload', async () => {
    const event = getEvent('order complete', {
      timestamp: 1700000000000,
      data: { value: 99.99, currency: 'EUR' },
      user: { email: 'test@test.com' },
    });
    const config: Config = {
      settings: baseSettings,
      mapping: {
        order: {
          complete: {
            settings: {
              value: 'data.value',
              currency: { key: 'data.currency', value: 'EUR' },
            },
          },
        },
      } as Rules,
    };

    const { elb: flowElb } = await startFlow();
    const destinationWithEnv = { ...destination, env: testEnv };
    await flowElb('walker destination', {
      code: destinationWithEnv,
      config: config,
    });
    await flowElb(event);

    const requestBody = JSON.parse(mockSendServer.mock.calls[0][1]);
    const conversion = requestBody.conversions[0];
    expect(conversion.value).toBe('99.99');
    expect(typeof conversion.value).toBe('string');
  });

  test('per-event eventId override via mapping.settings.eventId', async () => {
    const event = getEvent('order complete', {
      user: { email: 'test@test.com' },
    });
    const config: Config = {
      settings: baseSettings,
      mapping: {
        order: {
          complete: {
            settings: {
              eventId: { value: 'tw-override-abc12' },
            },
          },
        },
      } as Rules,
    };

    const { elb: flowElb } = await startFlow();
    const destinationWithEnv = { ...destination, env: testEnv };
    await flowElb('walker destination', {
      code: destinationWithEnv,
      config: config,
    });
    await flowElb(event);

    const requestBody = JSON.parse(mockSendServer.mock.calls[0][1]);
    expect(requestBody.conversions[0].event_id).toBe('tw-override-abc12');
  });

  test('number_items passthrough as integer', async () => {
    const event = getEvent('order complete', {
      data: { count: 3 },
      user: { email: 'test@test.com' },
    });
    const config: Config = {
      settings: baseSettings,
      mapping: {
        order: {
          complete: {
            settings: {
              number_items: 'data.count',
            },
          },
        },
      } as Rules,
    };

    const { elb: flowElb } = await startFlow();
    const destinationWithEnv = { ...destination, env: testEnv };
    await flowElb('walker destination', {
      code: destinationWithEnv,
      config: config,
    });
    await flowElb(event);

    const requestBody = JSON.parse(mockSendServer.mock.calls[0][1]);
    expect(requestBody.conversions[0].number_items).toBe(3);
  });

  test('identifiers array - each is a separate single-key object', async () => {
    const event = getEvent('order complete', {
      user: { email: 'test@test.com', phone: '+1234567890' },
      context: { twclid: ['raw-twclid', 0] },
    });
    const config: Config = {
      settings: {
        ...baseSettings,
        user_data: { twclid: 'context.twclid' },
      },
    };

    await destination.push(
      event,
      createMockContext({ config, env: testEnv, id: 'test-twitter' }),
    );

    const requestBody = JSON.parse(mockSendServer.mock.calls[0][1]);
    const identifiers = requestBody.conversions[0].identifiers;
    expect(identifiers.length).toBeGreaterThanOrEqual(3);
    for (const id of identifiers) {
      expect(Object.keys(id).length).toBe(1);
    }
  });

  describe('client IP and user agent auto-fill', () => {
    const ingest = {
      ...createIngest('test'),
      ip: '203.0.113.7',
      userAgent: 'Mozilla/5.0 test',
    };
    const sent = () => JSON.parse(mockSendServer.mock.calls[0][1]);
    const identifier = (key: string) =>
      sent().conversions[0].identifiers.find(
        (id: Record<string, string>) => key in id,
      )?.[key];

    test('fills client IP and user agent from ingest by default', async () => {
      await destination.push(
        createEvent({ name: 'form submit', user: { email: 'test@test.com' } }),
        createMockContext({
          config: { settings: { ...baseSettings } },
          env: testEnv,
          ingest,
        }),
      );
      expect(identifier('ip_address')).toBe('203.0.113.7');
      expect(identifier('user_agent')).toBeDefined();
    });

    test('falls back to event.user.ip and userAgent', async () => {
      await destination.push(
        createEvent({
          name: 'form submit',
          user: {
            email: 'test@test.com',
            ip: '198.51.100.2',
            userAgent: 'UA2',
          },
        }),
        createMockContext({
          config: { settings: { ...baseSettings } },
          env: testEnv,
        }),
      );
      expect(identifier('ip_address')).toBe('198.51.100.2');
      expect(identifier('user_agent')).toBeDefined();
    });

    test('sends neither when disabled with false', async () => {
      await destination.push(
        createEvent({ name: 'form submit', user: { email: 'test@test.com' } }),
        createMockContext({
          config: {
            settings: { ...baseSettings, ip: false, userAgent: false },
          },
          env: testEnv,
          ingest,
        }),
      );
      expect(identifier('ip_address')).toBeUndefined();
      expect(identifier('user_agent')).toBeUndefined();
    });

    test('lets an explicitly mapped value win', async () => {
      await destination.push(
        createEvent({ name: 'form submit', user: { email: 'test@test.com' } }),
        createMockContext({
          config: { settings: { ...baseSettings } },
          rule: {
            data: {
              map: {
                user_data: { map: { ip_address: { value: '10.0.0.1' } } },
              },
            },
          },
          data: { user_data: { ip_address: '10.0.0.1' } },
          env: testEnv,
          ingest,
        }),
      );
      expect(identifier('ip_address')).toBe('10.0.0.1');
    });
  });
});

describe('X user data key table', () => {
  it('drops a user key outside its key table and reports it once at ERROR', async () => {
    const bodies: string[] = [];
    const errors: unknown[] = [];
    // A flow file is not type-checked: its user_data can hold any key.
    const user_data: Record<string, string> = { em: 'user.email' };
    const { collector } = await startFlow({
      logger: {
        handler: (level, message, context) => {
          if (level === Logger.Level.ERROR) errors.push([message, context]);
        },
      },
      destinations: {
        twitter: {
          code: destinationTwitter,
          config: {
            settings: {
              ...examples.minimal.settings,
              ip: false,
              userAgent: false,
              user_data,
            },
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
          'X user data keys dropped, not in its key table: em',
        ),
        { step: 'destination.twitter', code: 'not-sent', event: 'form submit' },
      ],
    ]);
  });

  it('accepts a mapping object or a set array as a user_data value and refuses an unknown key', () => {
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
});

describe('X user_data order and rule data', () => {
  const settings: Settings = {
    pixelId: 'o8z6j',
    eventId: 'tw-o8z6j-o8z21',
    consumerKey: 'consumer-key',
    consumerSecret: 'consumer-secret',
    accessToken: 'access-token',
    accessTokenSecret: 'access-token-secret',
    // X sends no event without a primary identifier
    user_data: { twclid: { value: 's' } },
  };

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
        twitter: {
          code: destinationTwitter,
          config,
          env: {
            sendServer: async (url: string, body: string) => {
              calls.push([url, body]);
              return { data: {} };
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

  const twclid = (value: Mapping.Value): Mapping.Value => ({
    map: { user_data: { map: { twclid: value } } },
  });

  it.each([
    ['settings alone', undefined, undefined, 's'],
    ['config.data over settings', 'c', undefined, 'c'],
    ['the rule over config.data', 'c', 'r', 'r'],
  ])('user_data merge order: %s', async (_, configValue, ruleValue, sent) => {
    let runs = 0;
    const { calls } = await push({
      settings: { ...settings, user_data: { twclid: { value: 's' } } },
      data: configValue
        ? twclid({
            fn: () => {
              runs += 1;
              return configValue;
            },
          })
        : undefined,
      mapping: {
        product: {
          view: ruleValue ? { data: twclid({ value: ruleValue }) } : {},
        },
      },
    });

    expect(JSON.parse(calls[0][1]).conversions[0].identifiers).toContainEqual({
      twclid: sent,
    });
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
