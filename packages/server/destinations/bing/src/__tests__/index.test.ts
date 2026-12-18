import type { WalkerOS, Collector, Mapping } from '@walkeros/core';
import type { Config, Destination, Settings } from '../types';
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
import { destinationBing } from '..';
import { examples, schemas } from '../dev';

const { env } = examples;

describe('Server Destination Bing', () => {
  let destination: Destination;
  let elb: WalkerOS.Elb;
  const accessToken = 's3cr3t';
  const tagId = 'UET-12345';
  const mockSendServer = jest.fn();

  const testEnv = clone(env.push);
  testEnv.sendServer = mockSendServer;

  beforeEach(async () => {
    jest.clearAllMocks();

    mockSendServer.mockResolvedValue({
      data: JSON.stringify({ status: 'OK', requestId: 'req-1' }),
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
      id: 'test-bing',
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
        id: 'test-bing',
      }),
    ).rejects.toThrow('Config settings accessToken, tagId missing');
  });

  test('init - missing tagId throws', async () => {
    const mockCollector = {} as Collector.Instance;
    await expect(
      destination.init({
        config: { settings: { accessToken } as Settings },
        collector: mockCollector,
        env: testEnv,
        logger: createMockLogger(),
        id: 'test-bing',
      }),
    ).rejects.toThrow('Config settings tagId missing');
  });

  test('init - valid settings returns config with defaults', async () => {
    const config = await getConfig({ accessToken, tagId });
    expect(config).toEqual(
      expect.objectContaining({
        settings: expect.objectContaining({
          accessToken,
          tagId,
          url: 'https://capi.uet.microsoft.com/v1/',
          dataProvider: 'walkerOS',
        }),
      }),
    );
  });

  test('sends correct URL with tagId in path', async () => {
    const event = getEvent();
    const config: Config = {
      settings: { accessToken, tagId },
    };

    await destination.push(
      event,
      createMockContext({
        config,
        env: testEnv,
        id: 'test-bing',
      }),
    );

    expect(mockSendServer).toHaveBeenCalled();
    const [url, , options] = mockSendServer.mock.calls[0];
    expect(url).toBe(`https://capi.uet.microsoft.com/v1/${tagId}/events`);
    // Token MUST be in Authorization header, NOT in URL
    expect(url).not.toContain(accessToken);
    expect(options).toBeDefined();
    expect(options.headers.Authorization).toBe(`Bearer ${accessToken}`);
    expect(options.headers['Content-Type']).toBe('application/json');
  });

  test('body includes data array with single event and dataProvider', async () => {
    const event = getEvent();
    const config: Config = {
      settings: { accessToken, tagId },
    };

    await destination.push(
      event,
      createMockContext({
        config,
        env: testEnv,
        id: 'test-bing',
      }),
    );

    const body = JSON.parse(mockSendServer.mock.calls[0][1]);
    expect(body.data).toHaveLength(1);
    expect(body.dataProvider).toBe('walkerOS');
  });

  test('event has eventType (default custom), eventId, eventTime (unix seconds int), eventSourceUrl, adStorageConsent', async () => {
    const event = getEvent('page view', {
      timestamp: 1700000900000,
      source: {
        type: 'browser',
        platform: 'web',
        url: 'https://example.com/page',
      },
    });
    const config: Config = {
      settings: { accessToken, tagId },
    };

    await destination.push(
      event,
      createMockContext({
        config,
        env: testEnv,
        id: 'test-bing',
      }),
    );

    const body = JSON.parse(mockSendServer.mock.calls[0][1]);
    const bing = body.data[0];
    expect(bing.eventType).toBe('custom');
    expect(bing.eventName).toBe('page view');
    expect(bing.eventTime).toBe(1700000900);
    expect(Number.isInteger(bing.eventTime)).toBe(true);
    expect(bing.eventSourceUrl).toBe('https://example.com/page');
    expect(bing.eventId).toBe(event.id);
    expect(bing.adStorageConsent).toBe('G');
  });

  test('eventType "pageLoad" when mapping.settings.eventType is "pageLoad"', async () => {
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
        settings: { accessToken, tagId },
        mapping: {
          page: {
            view: {
              settings: { eventType: 'pageLoad' },
            },
          },
        },
      },
    });

    await elb(event);

    const body = JSON.parse(mockSendServer.mock.calls[0][1]);
    const bing = body.data[0];
    expect(bing.eventType).toBe('pageLoad');
    // pageLoad events should not include eventName
    expect(bing.eventName).toBeUndefined();
  });

  test('properties go into customData (not flat on event root)', async () => {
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
        settings: { accessToken, tagId },
        mapping: {
          order: {
            complete: {
              name: 'purchase',
              data: {
                map: {
                  customData: {
                    map: {
                      value: 'data.value',
                      currency: 'data.currency',
                      transactionId: 'data.id',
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
    const bing = body.data[0];
    expect(bing.customData).toEqual({
      value: 100,
      currency: 'EUR',
      transactionId: 'ORD-1',
    });
    expect((bing as Record<string, unknown>).value).toBeUndefined();
    expect((bing as Record<string, unknown>).currency).toBeUndefined();
  });

  test('userData present as empty object when no identity set', async () => {
    const event = getEvent();
    const config: Config = {
      settings: { accessToken, tagId },
    };

    await destination.push(
      event,
      createMockContext({
        config,
        env: testEnv,
        id: 'test-bing',
      }),
    );

    const body = JSON.parse(mockSendServer.mock.calls[0][1]);
    const bing = body.data[0];
    expect(bing.userData).toBeDefined();
    expect(bing.userData).toEqual({});
  });

  test('continueOnValidationError passed through when set', async () => {
    const event = getEvent();
    const config: Config = {
      settings: { accessToken, tagId, continueOnValidationError: true },
    };

    await destination.push(
      event,
      createMockContext({
        config,
        env: testEnv,
        id: 'test-bing',
      }),
    );

    const body = JSON.parse(mockSendServer.mock.calls[0][1]);
    expect(body.continueOnValidationError).toBe(true);
  });

  test('user_data mapping resolves from settings', async () => {
    const event = createEvent({
      name: 'form submit',
      user: { email: 'u@example.com', id: 'user-123' },
    });
    const config: Config = {
      settings: {
        accessToken,
        tagId,
        user_data: { em: 'user.email', externalId: 'user.id' },
      },
    };

    await destination.push(
      event,
      createMockContext({
        config,
        env: testEnv,
        id: 'test-bing',
      }),
    );

    const body = JSON.parse(mockSendServer.mock.calls[0][1]);
    const userData = body.data[0].userData;
    // externalId is NOT hashed in Bing CAPI
    expect(userData.externalId).toBe('user-123');
  });

  test('environment customization', async () => {
    const customSendServer = jest.fn();
    customSendServer.mockResolvedValue({
      data: JSON.stringify({ status: 'OK' }),
    });

    const customEnv = { sendServer: customSendServer };
    const event = getEvent();
    const config: Config = {
      settings: { accessToken, tagId },
    };

    await destination.push(
      event,
      createMockContext({
        config,
        env: customEnv,
        id: 'test-bing',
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
      settings: { accessToken, tagId },
    };

    await expect(
      destination.push(
        event,
        createMockContext({
          config,
          env: testEnv,
          id: 'test-bing',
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
        settings: { accessToken, tagId },
      },
    });

    await elb(event);

    expect(mockSendServer).toHaveBeenCalledTimes(1);
    const [url, bodyStr, options] = mockSendServer.mock.calls[0];
    expect(url).toBe(`https://capi.uet.microsoft.com/v1/${tagId}/events`);
    expect(options.headers.Authorization).toBe(`Bearer ${accessToken}`);
    const body = JSON.parse(bodyStr);
    expect(body.dataProvider).toBe('walkerOS');
    expect(body.data[0].eventType).toBe('custom');
    expect(body.data[0].eventName).toBe('page view');
    expect(body.data[0].eventSourceUrl).toBe('https://example.com/home');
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
          config: { settings: { accessToken, tagId } },
          env: testEnv,
          ingest,
        }),
      );
      expect(sent().data[0].userData.clientIpAddress).toBe('203.0.113.7');
      expect(sent().data[0].userData.clientUserAgent).toBeDefined();
    });

    test('falls back to event.user.ip and userAgent', async () => {
      await destination.push(
        getEvent('entity action', {
          user: { id: 'us3r', ip: '198.51.100.2', userAgent: 'UA2' },
        }),
        createMockContext({
          config: { settings: { accessToken, tagId } },
          env: testEnv,
        }),
      );
      expect(sent().data[0].userData.clientIpAddress).toBe('198.51.100.2');
      expect(sent().data[0].userData.clientUserAgent).toBeDefined();
    });

    test('sends neither when disabled with false', async () => {
      await destination.push(
        getEvent(),
        createMockContext({
          config: {
            settings: { accessToken, tagId, ip: false, userAgent: false },
          },
          env: testEnv,
          ingest,
        }),
      );
      expect(sent().data[0].userData.clientIpAddress).toBeUndefined();
      expect(sent().data[0].userData.clientUserAgent).toBeUndefined();
    });

    test('lets an explicitly mapped value win', async () => {
      await destination.push(
        getEvent(),
        createMockContext({
          config: { settings: { accessToken, tagId } },
          rule: {
            data: {
              map: {
                userData: { map: { clientIpAddress: { value: '10.0.0.1' } } },
              },
            },
          },
          data: { userData: { clientIpAddress: '10.0.0.1' } },
          env: testEnv,
          ingest,
        }),
      );
      expect(sent().data[0].userData.clientIpAddress).toBe('10.0.0.1');
    });
  });
});

describe('Bing userData key table', () => {
  /** One form submit through a real collector: the body sent and the ERROR lines. */
  async function push(config: Config) {
    const bodies: string[] = [];
    const errors: unknown[] = [];
    const { collector } = await startFlow({
      logger: {
        handler: (level, message, context) => {
          if (level === Logger.Level.ERROR) errors.push([message, context]);
        },
      },
      destinations: {
        bing: {
          code: destinationBing,
          config,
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
    await collector.command('shutdown');
    expect(result.ok).toBe(true);
    expect(bodies).toHaveLength(1);
    return { body: bodies[0], errors };
  }

  const settings: Settings = {
    accessToken: 's3cr3t',
    tagId: 'UET-12345',
    ip: false,
    userAgent: false,
  };

  it('drops a user key outside its key table and reports it once at ERROR', async () => {
    // A flow file is not type-checked: its user_data can hold any key.
    const user_data: Record<string, string> = { email: 'user.email' };
    const { body, errors } = await push({
      settings: { ...settings, user_data },
    });

    expect(body).not.toContain('person@example.com');
    expect(body).not.toContain('"email"');
    expect(errors).toEqual([
      [
        expect.stringContaining(
          'Bing user data keys dropped, not in its key table: email',
        ),
        { step: 'destination.bing', code: 'not-sent', event: 'form submit' },
      ],
    ]);
  });

  it.each(['user_data', 'userData'])(
    'reads a %s object in the data as userData and hashes it, never as customData',
    async (key) => {
      const { body, errors } = await push({
        settings,
        data: { map: { [key]: { map: { em: 'user.email' } } } },
      });
      const sent = JSON.parse(body).data[0];

      expect(body).not.toContain('person@example.com');
      expect(sent.customData).toBeUndefined();
      // sha256('person@example.com')
      expect(sent.userData).toEqual({
        em: '542d240129883c019e106e3b1b2d3f3cb3537c43c425364de8e951d5a3083345',
      });
      expect(errors).toEqual([]);
    },
  );

  it('accepts a mapping object or a set array as a user_data value and refuses an unknown key', () => {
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
});

describe('Bing user_data order and rule data', () => {
  const settings: Settings = { accessToken: 's3cr3t', tagId: 'UET-12345' };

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
        bing: {
          code: destinationBing,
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

  const msclkid = (value: Mapping.Value): Mapping.Value => ({
    map: { user_data: { map: { msclkid: value } } },
  });

  it.each([
    ['settings alone', undefined, undefined, 's'],
    ['config.data over settings', 'c', undefined, 'c'],
    ['the rule over config.data', 'c', 'r', 'r'],
  ])('user_data merge order: %s', async (_, configValue, ruleValue, sent) => {
    let runs = 0;
    const { calls } = await push({
      settings: { ...settings, user_data: { msclkid: { value: 's' } } },
      data: configValue
        ? msclkid({
            fn: () => {
              runs += 1;
              return configValue;
            },
          })
        : undefined,
      mapping: {
        product: {
          view: ruleValue ? { data: msclkid({ value: ruleValue }) } : {},
        },
      },
    });

    expect(JSON.parse(calls[0][1]).data[0].userData.msclkid).toBe(sent);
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
