import type {
  Collector,
  Destination as CoreDestination,
  Mapping,
  StandardEventName,
  WalkerOS,
} from '@walkeros/core';
import type { Config, Destination, Rule, Settings } from '../types';
import {
  clone,
  createEvent,
  createIngest,
  createMockContext,
  createMockLogger,
  getEvent,
  Level,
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
      data: { eventsReceived: 1 },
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
    const event = getEvent('order complete', {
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
    expect(bing.eventName).toBe('order complete');
    expect(bing.eventTime).toBe(1700000900);
    expect(Number.isInteger(bing.eventTime)).toBe(true);
    expect(bing.eventSourceUrl).toBe('https://example.com/page');
    expect(bing.eventId).toBe(event.id);
    expect(bing.adStorageConsent).toBe('G');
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
      data: { eventsReceived: 1 },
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
    expect(body.data[0].eventType).toBe('pageLoad');
    expect(body.data[0].eventName).toBeUndefined();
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

describe('Bing event types, root fields and answers', () => {
  const settings: Settings = {
    accessToken: 's3cr3t',
    tagId: 'UET-12345',
    ip: false,
    userAgent: false,
  };

  /** One event through a real collector: what was sent, the result, the lines. */
  async function run(
    name: StandardEventName,
    rule: Rule | undefined,
    answer: unknown = { eventsReceived: 1 },
  ) {
    const sent: Record<string, unknown>[] = [];
    const logs: { level: Level; message: string }[] = [];
    const [entity, action] = name.split(' ');
    const { collector } = await startFlow({
      logger: {
        level: 'DEBUG',
        handler: (level, message) => void logs.push({ level, message }),
      },
      destinations: {
        bing: {
          code: destinationBing,
          config: {
            settings,
            mapping: rule ? { [entity]: { [action]: rule } } : undefined,
          },
          env: {
            sendServer: async (_url: string, body: string) => {
              sent.push(JSON.parse(body).data[0]);
              return { data: answer };
            },
          },
        },
      },
    });
    const result = await collector.push(getEvent(name));
    const lines = (level: Level) =>
      logs.filter((line) => line.level === level).map(({ message }) => message);
    return { sent, result, lines };
  }

  const data = (map: Mapping.Map): Rule => ({ data: { map } });

  it.each<
    [StandardEventName, string, string, Rule | undefined, string | undefined]
  >([
    ['page view', 'pageLoad', 'no rule', undefined, undefined],
    [
      'page view',
      'custom',
      'the rule eventType',
      { settings: { eventType: 'custom' } },
      'page view',
    ],
    [
      'page view',
      'custom',
      'a mapped eventType',
      data({ eventType: { value: 'custom' } }),
      'page view',
    ],
    [
      'page view',
      'custom',
      'a rule name',
      { name: 'view_content' },
      'view_content',
    ],
    ['form submit', 'custom', 'no rule', undefined, 'form submit'],
    [
      'form submit',
      'pageLoad',
      'the rule eventType',
      { settings: { eventType: 'pageLoad' } },
      undefined,
    ],
  ])(
    'sends %s as eventType %s (%s)',
    async (name, eventType, _, rule, eventName) => {
      const { sent } = await run(name, rule);

      expect(sent).toHaveLength(1);
      expect(sent[0].eventType).toBe(eventType);
      expect(sent[0].eventName).toBe(eventName);
    },
  );

  it('sends mapped root fields at the event root', async () => {
    const root = {
      pageLoadId: 'bcf3000b-65fa-4cd2-808a-8a6cf2b1d0a5',
      referrerUrl: 'https://www.bing.com/',
      pageTitle: 'Wall Clocks',
      keywords: 'clocks,homedecor',
      eventId: '1234567-54422',
      eventSourceUrl: 'https://www.example.com/clocks',
      adStorageConsent: 'D',
    };
    const { sent } = await run(
      'order complete',
      data({
        ...Object.fromEntries(
          Object.entries(root).map(([key, value]) => [key, { value }]),
        ),
        value: 'data.value',
      }),
    );

    expect(sent).toEqual([
      {
        eventType: 'custom',
        eventName: 'order complete',
        eventTime: expect.any(Number),
        ...root,
        userData: {},
        customData: { value: 462 },
      },
    ]);
  });

  it.each([['granted'], [true], ['d']])(
    'fails an adStorageConsent that is neither G nor D before the send (%s)',
    async (value) => {
      const { sent, result, lines } = await run(
        'order complete',
        data({ adStorageConsent: { value } }),
      );

      expect(sent).toEqual([]);
      expect(result.failed?.bing?.reason).toMatchObject({
        code: 'mapping',
        message: 'Bing adStorageConsent is not G or D',
        retryable: false,
      });
      expect(lines(Level.ERROR)).toHaveLength(1);
    },
  );

  const consentMap = (value: Mapping.Value): Mapping.Value => ({
    map: { adStorageConsent: value },
  });
  const consent = { marketing: true };
  it.each<[string, Pick<Config, 'data' | 'mapping'>, boolean]>([
    [
      'a gate in the rule data',
      {
        mapping: {
          order: { complete: { data: consentMap({ fn: () => 'G', consent }) } },
        },
      },
      true,
    ],
    [
      'a gate in config.data',
      { data: consentMap({ fn: () => 'G', consent }) },
      true,
    ],
    [
      'a gate with D as its fallback',
      { data: consentMap({ fn: () => 'G', value: 'D', consent }) },
      false,
    ],
  ])(
    "sends the visitor's choice as adStorageConsent (%s)",
    async (_, config, named) => {
      const push = async (marketing: boolean) => {
        const sent: Record<string, unknown>[] = [];
        const lines: { level: Level; message: string }[] = [];
        const { collector } = await startFlow({
          logger: {
            level: 'DEBUG',
            handler: (level, message) => void lines.push({ level, message }),
          },
          destinations: {
            bing: {
              code: destinationBing,
              config: { settings, ...config },
              env: {
                sendServer: async (_url: string, body: string) => {
                  sent.push(JSON.parse(body).data[0]);
                  return { data: {} };
                },
              },
            },
          },
        });
        const result = await collector.push(
          getEvent('order complete', { consent: { marketing } }),
        );

        expect(result.ok).toBe(true);
        expect(sent).toHaveLength(1);
        return {
          consent: sent[0].adStorageConsent,
          lines: lines.filter(({ message }) =>
            message.includes('adStorageConsent'),
          ),
        };
      };

      expect(await push(true)).toEqual({ consent: 'G', lines: [] });
      expect(await push(false)).toEqual({
        consent: 'D',
        lines: named
          ? [
              {
                level: Level.DEBUG,
                message: 'Bing adStorageConsent resolves to nothing, sent as D',
              },
            ]
          : [],
      });
    },
  );

  it.each<[string, unknown, string[]]>([
    [
      'names the fields Microsoft removed under a 200 in one WARN line',
      examples.step.fieldsRemoved.respond?.body,
      [
        expect.stringContaining(
          'Microsoft removed fields it cannot accept: data[0].referrerUrl InvalidUrl, data[0].userData.em InvalidSha256',
        ),
      ],
    ],
    [
      'writes no value of a removed field into the WARN line',
      {
        error: {
          details: [
            {
              propertyName: 'data[0].userData.em',
              attemptedValue: 'person@example.com',
              errorCode: 'InvalidSha256',
              isWarning: true,
            },
          ],
        },
      },
      [expect.not.stringContaining('person@example.com')],
    ],
    ['writes no WARN line for an answer without removed fields', '', []],
  ])('%s', async (_, answer, warnings) => {
    const { result, lines } = await run('order complete', undefined, answer);

    expect(result.ok).toBe(true);
    expect(lines(Level.WARN)).toEqual(warnings);
  });

  // The published mapping is a function of price and quantity
  it.each<[string, WalkerOS.Properties, number | undefined]>([
    ['numbers', { price: 89.99, quantity: 2 }, 179.98],
    ['numeric text', { price: '89.99', quantity: '2' }, 179.98],
    ['no quantity', { price: 89.99 }, 89.99],
    ['a free product', { price: 0, quantity: 2 }, 0],
    ['no price', { quantity: 2 }, undefined],
    ['a price that is no number', { price: 'free', quantity: 2 }, undefined],
  ])(
    'the add to cart value counts the quantity (%s)',
    async (_, data, value) => {
      const { addToCart } = examples.step;
      const calls: string[] = [];
      const destinations: CoreDestination.InitDestinations = {
        bing: {
          code: destinationBing,
          config: {
            settings,
            // As published: the example's rule is not typed for this package.
            mapping: { product: { add: addToCart.mapping ?? {} } },
          },
          env: {
            sendServer: async (_url: string, body: string) => {
              calls.push(body);
              return { data: {} };
            },
          },
        },
      };
      const { collector } = await startFlow({ destinations });
      await collector.push(createEvent({ name: 'product add', data }));

      expect(JSON.parse(calls[0]).data[0].customData.value).toBe(value);
    },
  );
});

describe('Bing client IP and user agent behind a consent gate', () => {
  const settings: Settings = { accessToken: 's3cr3t', tagId: 'UET-12345' };
  const gate = (key: string): Mapping.Value => ({
    key,
    consent: { marketing: true },
  });
  const map = {
    clientIpAddress: gate('user.ip'),
    clientUserAgent: gate('user.userAgent'),
  };
  const data = (key: string): Mapping.Value => ({
    map: { [key]: { map } },
  });
  const rule = { order: { complete: {} } };
  const mapped = { ip: '198.51.100.2', userAgent: 'mapped agent' };

  it.each<[string, Config, object]>([
    [
      'settings.user_data',
      { settings: { ...settings, user_data: map }, mapping: rule },
      mapped,
    ],
    [
      'config.data.user_data',
      { settings, data: data('user_data'), mapping: rule },
      mapped,
    ],
    [
      'the rule data.user_data',
      {
        settings,
        mapping: { order: { complete: { data: data('user_data') } } },
      },
      mapped,
    ],
    [
      'config.data.userData',
      { settings, data: data('userData'), mapping: rule },
      mapped,
    ],
    [
      'the rule data.userData',
      {
        settings,
        mapping: { order: { complete: { data: data('userData') } } },
      },
      mapped,
    ],
  ])('fills no default a mapping names (%s)', async (_, config, granted) => {
    const sent = async (marketing: boolean) => {
      const bodies: string[] = [];
      const { collector } = await startFlow({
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
      await collector.push(
        getEvent('order complete', {
          user: { ...mapped },
          consent: { marketing },
        }),
        {
          ingest: {
            ...createIngest('express'),
            ip: '203.0.113.7',
            userAgent: 'visitor agent',
          },
        },
      );
      const { clientIpAddress: ip, clientUserAgent: userAgent } = JSON.parse(
        bodies[0],
      ).data[0].userData;
      return JSON.parse(JSON.stringify({ ip, userAgent }));
    };

    expect(await sent(false)).toEqual({});
    expect(await sent(true)).toEqual(granted);
  });
});
