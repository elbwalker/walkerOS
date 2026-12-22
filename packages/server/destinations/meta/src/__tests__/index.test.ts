import type { WalkerOS, Collector, Mapping } from '@walkeros/core';
import type { Config, Destination, Rule, Rules, Settings } from '../types';
import {
  clone,
  getEvent,
  getMappingValue,
  createIngest,
  createMockContext,
  createMockLogger,
  Logger,
  StepError,
} from '@walkeros/core';
import { startFlow } from '@walkeros/collector';
import { destinationMeta } from '..';
import { examples } from '../dev';

const { env } = examples;

describe('Server Destination Meta', () => {
  let destination: Destination;
  let elb: WalkerOS.Elb;
  const accessToken = 's3cr3t';
  const pixelId = 'p1x3l1d';
  const mockSendServer = jest.fn();

  const testEnv = clone(env.push);
  testEnv.sendServer = mockSendServer;

  beforeEach(async () => {
    jest.clearAllMocks();

    // Reset mockSendServer to default successful response
    mockSendServer.mockResolvedValue({
      data: {
        events_received: 1,
        messages: [],
        fbtrace_id: 'abc',
      },
    });

    destination = jest.requireActual('../').default;

    ({ elb } = await startFlow());
  });

  afterEach(() => {});

  async function getConfig(settings: Partial<Settings> = {}) {
    const mockCollector = {} as Collector.Instance;
    return (await destination.init({
      config: { settings: settings as Settings },
      collector: mockCollector,
      env: testEnv,
      logger: createMockLogger(),
      id: 'test-meta',
    })) as Config;
  }

  test('init', async () => {
    const mockCollector = {} as Collector.Instance;
    await expect(
      destination.init({
        config: {},
        collector: mockCollector,
        env: testEnv,
        logger: createMockLogger(),
        id: 'test-meta',
      }),
    ).rejects.toThrow('Config settings accessToken, pixelId missing');
    await expect(
      destination.init({
        config: { settings: { accessToken, pixelId: '' } },
        collector: mockCollector,
        env: testEnv,
        logger: createMockLogger(),
        id: 'test-meta',
      }),
    ).rejects.toThrow('Config settings pixelId missing');

    const config = await getConfig({ accessToken, pixelId });
    expect(config).toEqual(
      expect.objectContaining({
        settings: { accessToken, pixelId },
      }),
    );
  });

  test('testCode', async () => {
    const mockCollector = {} as Collector.Instance;
    const event = getEvent();
    const config: Config = {
      settings: { accessToken, pixelId, test_event_code: 'TEST' },
      mapping: {
        order: { complete: examples.step.purchase.mapping },
      } as Rules,
    };

    await destination.push(
      event,
      createMockContext({
        config,
        env: testEnv,
        id: 'test-meta',
      }),
    );

    expect(mockSendServer).toHaveBeenCalled();
    const requestBody = JSON.parse(mockSendServer.mock.calls[0][1]);
    expect(requestBody.test_event_code).toEqual('TEST');
  });

  test('access token sent in Authorization header, not URL', async () => {
    const event = getEvent();
    const config: Config = {
      settings: { accessToken, pixelId },
    };

    await destination.push(
      event,
      createMockContext({
        config,
        env: testEnv,
        id: 'test-meta',
      }),
    );

    expect(mockSendServer).toHaveBeenCalled();
    const url = mockSendServer.mock.calls[0][0];
    const options = mockSendServer.mock.calls[0][2];

    expect(url).not.toContain('access_token');
    expect(url).not.toContain(accessToken);
    expect(options.headers.Authorization).toBe(`Bearer ${accessToken}`);
  });

  test.each([
    ['https://graph.facebook.com/v22.0', 'without a trailing slash'],
    ['https://graph.facebook.com/v22.0/', 'with a trailing slash'],
  ])('endpoint from url %s (%s)', async (url) => {
    const config: Config = {
      settings: { accessToken, pixelId: '1234567890', url },
    };

    await destination.push(
      getEvent(),
      createMockContext({ config, env: testEnv, id: 'test-meta' }),
    );

    expect(mockSendServer.mock.calls[0][0]).toBe(
      'https://graph.facebook.com/v22.0/1234567890/events',
    );
  });

  test('drops a user key outside its key table and reports it once at ERROR', async () => {
    const logger = createMockLogger();
    const event = getEvent('entity action', {
      user: { id: 'us3r', email: 'private@example.com' },
    });
    const config: Config = {
      settings: { accessToken, pixelId, user_data: { em: 'user.email' } },
    };
    const { collector } = await startFlow();
    const report = jest.spyOn(collector.causeLog!, 'report');
    const rule: Rule = {
      data: {
        map: {
          user_data: {
            map: { email: 'user.email', fbclid: { value: 'abc' } },
          },
        },
      },
    };

    await destination.push(
      event,
      createMockContext({
        config,
        rule,
        collector,
        data: await getMappingValue(event, rule.data, { collector }),
        env: testEnv,
        id: 'test-meta',
        logger,
      }),
    );

    expect(report).toHaveBeenCalledTimes(1);
    expect(report).toHaveBeenCalledWith(
      { step: 'destination.test-meta', code: 'not-sent' },
      expect.stringContaining(
        'Meta user data keys dropped, not in its key table: email',
      ),
      { event: 'entity action' },
      'error',
    );
    expect(JSON.stringify(report.mock.calls)).not.toContain(
      'private@example.com',
    );

    const body = mockSendServer.mock.calls[0][1];
    const { user_data } = JSON.parse(body).data[0];
    expect(Object.keys(user_data).sort()).toEqual(['em', 'fbc']);
    expect(body).not.toContain('private@example.com');
  });

  test('does not warn for known user_data keys', async () => {
    const logger = createMockLogger();
    const config: Config = {
      settings: {
        accessToken,
        pixelId,
        user_data: { em: 'user.email', fbclid: { value: 'abc' } },
      },
    };

    await destination.push(
      getEvent(),
      createMockContext({ config, env: testEnv, id: 'test-meta', logger }),
    );

    expect(logger.warn).not.toHaveBeenCalled();
  });

  describe('client IP and user agent auto-fill', () => {
    const ingest = {
      ...createIngest('test'),
      ip: '203.0.113.7',
      userAgent: 'Mozilla/5.0 test',
    };
    const sentUserData = () =>
      JSON.parse(mockSendServer.mock.calls[0][1]).data[0].user_data;

    test('fills client IP and user agent from ingest by default', async () => {
      await destination.push(
        getEvent(),
        createMockContext({
          config: { settings: { accessToken, pixelId } },
          env: testEnv,
          ingest,
        }),
      );
      expect(sentUserData()).toMatchObject({
        client_ip_address: '203.0.113.7',
        client_user_agent: 'Mozilla/5.0 test',
      });
    });

    test('falls back to event.user.ip and userAgent', async () => {
      const event = getEvent('entity action', {
        user: { id: 'us3r', ip: '198.51.100.2', userAgent: 'UA2' },
      });
      await destination.push(
        event,
        createMockContext({
          config: { settings: { accessToken, pixelId } },
          env: testEnv,
        }),
      );
      expect(sentUserData()).toMatchObject({
        client_ip_address: '198.51.100.2',
        client_user_agent: 'UA2',
      });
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
      expect(sentUserData()).not.toHaveProperty('client_ip_address');
      expect(sentUserData()).not.toHaveProperty('client_user_agent');
    });

    test('lets an explicitly mapped value win', async () => {
      await destination.push(
        getEvent(),
        createMockContext({
          config: { settings: { accessToken, pixelId } },
          rule: {
            data: {
              map: {
                user_data: {
                  map: { client_ip_address: { value: '10.0.0.1' } },
                },
              },
            },
          },
          data: { user_data: { client_ip_address: '10.0.0.1' } },
          env: testEnv,
          ingest,
        }),
      );
      expect(sentUserData().client_ip_address).toBe('10.0.0.1');
    });

    test("gates the ip setting on the event's own consent, never the collector's", async () => {
      const { collector, elb } = await startFlow({
        destinations: {
          meta: {
            code: destination,
            env: testEnv,
            config: {
              settings: {
                accessToken,
                pixelId,
                ip: { key: 'ingest.ip', consent: { marketing: true } },
              },
            },
          },
        },
      });
      const sentIp = (call: number) =>
        JSON.parse(mockSendServer.mock.calls[call][1]).data[0].user_data
          .client_ip_address;

      await collector.push(
        getEvent('order complete', { consent: { marketing: true } }),
        { ingest: { ...ingest, ip: '192.0.2.1' } },
      );
      await elb('walker consent', { marketing: true });
      await collector.push(
        getEvent('order complete', { consent: { marketing: false } }),
        { ingest: { ...ingest, ip: '192.0.2.2' } },
      );

      expect(mockSendServer).toHaveBeenCalledTimes(2);
      expect(sentIp(0)).toBe('192.0.2.1');
      expect(sentIp(1)).toBeUndefined();
    });
  });

  test('environment customization', async () => {
    const customSendServer = jest.fn();
    customSendServer.mockResolvedValue({ data: {} });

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
        id: 'test-meta',
      }),
    );

    expect(customSendServer).toHaveBeenCalled();
    expect(mockSendServer).not.toHaveBeenCalled();
  });

  test('error', async () => {
    mockSendServer.mockRejectedValue(
      new StepError('HTTP 400', { code: 'transport', status: 400 }),
    );
    const mockCollector = {} as Collector.Instance;
    const event = getEvent();
    const config: Config = {
      settings: { accessToken, pixelId, test_event_code: 'TEST' },
      mapping: {
        order: { complete: examples.step.purchase.mapping },
      } as Rules,
    };

    await expect(
      destination.push(
        event,
        createMockContext({
          config,
          env: testEnv,
          id: 'test-meta',
        }),
      ),
    ).rejects.toThrow();
  });

  test('fbclid', async () => {
    const mockCollector = {} as Collector.Instance;
    const event = getEvent();
    const config: Config = {
      settings: {
        accessToken,
        pixelId,
        user_data: { fbclid: { value: 'abc' } },
      },
      mapping: {
        order: { complete: examples.step.purchase.mapping },
      } as Rules,
    };

    await destination.push(
      event,
      createMockContext({
        config,
        env: testEnv,
        id: 'test-meta',
      }),
    );
    const requestBody = JSON.parse(mockSendServer.mock.calls[0][1]);
    expect(requestBody.data[0].user_data.fbc).toContain('.abc');
  });

  test('userData', async () => {
    const event = getEvent();
    const config: Config = {
      settings: {
        pixelId: 'p1x3l1d',
        accessToken: 's3cr3t',
        user_data: {
          external_id: { set: ['user.device', 'user.session'] },
        },
      },
      data: {
        map: {
          user_data: {
            map: {
              fn: { value: 'elb' },
            },
          },
        },
      },
      mapping: {
        entity: {
          action: {
            data: {
              map: {
                user_data: {
                  map: {
                    ph: { value: '+49 170 1234567' },
                  },
                },
              },
            },
          },
        },
      },
    };

    const { elb } = await startFlow();

    const destinationWithEnv = {
      ...destination,
      env: testEnv,
    };
    await elb('walker destination', {
      code: destinationWithEnv,
      config: config,
    });
    const result = await elb(event);

    const requestBody = JSON.parse(mockSendServer.mock.calls[0][1]);
    expect(requestBody.data[0].user_data).toEqual({
      fn: expect.any(String), // from destination config data
      external_id: [
        'cc8e27118413234d4297ed00a02711365312c79325df9b5b8f4199cbd0b96e7e',
        '9176e6f336dbdb4f99b0e45cbd7e41e0e2323812b236822842a61ffbd362ac8c',
      ], // from custom user_data
      ph: expect.any(String), // from mapping
    });
  });

  test('a rule user_data key wins over settings.user_data', async () => {
    const event = getEvent('order complete', {
      source: {
        type: 'browser',
        platform: 'web',
        url: 'https://shop.example.com/checkout',
      },
    });

    const config: Config = {
      settings: {
        pixelId: 'p1x3l1d',
        accessToken: 's3cr3t',
        user_data: {
          external_id: { set: ['user.device', 'user.session'] },
        },
      },
      mapping: {
        order: { complete: examples.step.purchase.mapping },
      } as Rules,
    };

    const { elb } = await startFlow();
    const destinationWithEnv = {
      ...destination,
      env: testEnv,
    };
    await elb('walker destination', {
      code: destinationWithEnv,
      config: config,
    });
    const result = await elb(event);

    expect(result.done).toBeDefined();
    expect(Object.keys(result.done!)).toHaveLength(1);
    const requestBody = JSON.parse(mockSendServer.mock.calls[0][1]);
    // The rule maps external_id from user.id, which replaces the settings'
    // device and session ids: the rule's value wins per key.
    expect(requestBody.data[0].user_data).toEqual({
      external_id:
        '273f9a3cb7d30a28b5e1a1040f4f0becae0bb574fab1f05e5653e78e93d2eb69',
    });
  });

  test('delivers an answer after 12 s within config.timeout 15000', async () => {
    jest.useFakeTimers();
    const fetch = jest
      .spyOn(globalThis, 'fetch')
      .mockImplementation(
        () =>
          new Promise<Response>((resolve) =>
            setTimeout(
              () =>
                resolve(new Response('{"events_received":1}', { status: 200 })),
              12000,
            ),
          ),
      );
    const { collector } = await startFlow({
      destinations: {
        meta: {
          code: destination,
          config: { timeout: 15000, settings: { accessToken, pixelId } },
        },
      },
    });

    const pushed = collector.push(getEvent('page view'));
    await jest.advanceTimersByTimeAsync(12000);

    expect((await pushed).done?.meta).toBeDefined();
    fetch.mockRestore();
    jest.useRealTimers();
  });
});

describe('Meta event root', () => {
  const settings: Settings = { accessToken: 's3cr3t', pixelId: 'p1x3l1d' };

  /** One product add mapped by `map`: the bodies sent and the ERROR lines. */
  async function push(map: Mapping.Map) {
    const bodies: string[] = [];
    const errors: unknown[] = [];
    const { collector } = await startFlow({
      logger: {
        handler: (level, message, context) => {
          if (level === Logger.Level.ERROR) errors.push([message, context]);
        },
      },
      destinations: {
        meta: {
          code: destinationMeta,
          config: {
            settings,
            mapping: { product: { add: { data: { map } } } },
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
      getEvent('product add', { user: { email: 'person@example.com' } }),
    );
    return { result, bodies, errors };
  }

  it.each<[string, Mapping.Value]>([
    ['opt_out', { value: 'yes' }],
    ['data_processing_options', { value: 'LDU' }],
    ['data_processing_options_country', { value: '1' }],
  ])(
    'fails a protection field of the wrong type before the send: %s',
    async (field, value) => {
      const { result, bodies } = await push({ [field]: value });

      expect(bodies).toEqual([]);
      const reason = result.failed?.meta?.reason;
      expect(reason).toMatchObject({ code: 'mapping', retryable: false });
      expect(reason?.message).toContain(field);
      expect(reason?.message).not.toMatch(/yes|LDU|'1'|"1"/);
    },
  );

  it('sends protection fields of their documented type at the root', async () => {
    const { result, bodies } = await push({
      opt_out: { value: true },
      data_processing_options: { set: [{ value: 'LDU' }] },
      data_processing_options_country: { value: 1 },
      data_processing_options_state: { value: 1000 },
    });

    expect(result.ok).toBe(true);
    expect(JSON.parse(bodies[0]).data[0]).toMatchObject({
      opt_out: true,
      data_processing_options: ['LDU'],
      data_processing_options_country: 1,
      data_processing_options_state: 1000,
    });
  });

  it('sends a business messaging event as Meta documents it', async () => {
    const { result, bodies, errors } = await push({
      action_source: { value: 'business_messaging' },
      messaging_channel: { value: 'whatsapp' },
      user_data: {
        map: {
          whatsapp_business_account_id: { value: 'w4b4' },
          ctwa_clid: { value: 'cl1ck' },
        },
      },
    });

    expect(result.ok).toBe(true);
    expect(errors).toEqual([]);
    expect(JSON.parse(bodies[0]).data[0]).toMatchObject({
      action_source: 'business_messaging',
      messaging_channel: 'whatsapp',
      user_data: { whatsapp_business_account_id: 'w4b4', ctwa_clid: 'cl1ck' },
    });
  });

  it('leaves out mapped root keys Meta does not define and names them in one ERROR line', async () => {
    const { result, bodies, errors } = await push({
      custom_data: { map: { value: 'data.price' } },
      value: 'data.price',
      email: 'user.email',
      opt_out: { value: true },
    });

    expect(result.ok).toBe(true);
    const [sent] = JSON.parse(bodies[0]).data;
    expect(sent).toMatchObject({ custom_data: { value: 420 }, opt_out: true });
    expect(sent).not.toHaveProperty('value');
    expect(sent).not.toHaveProperty('email');
    expect(bodies[0]).not.toContain('person@example.com');
    expect(errors).toEqual([
      [
        expect.stringContaining(
          'Meta event keys value, email left out: map business data under custom_data and identity under user_data',
        ),
        { step: 'destination.meta', code: 'not-sent', event: 'product add' },
      ],
    ]);
    expect(JSON.stringify(errors)).not.toContain('person@example.com');
  });
});

describe('Meta user_data order and rule data', () => {
  const settings: Settings = { accessToken: 's3cr3t', pixelId: 'p1x3l1d' };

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
        meta: {
          code: destinationMeta,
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

  const fbp = (value: Mapping.Value): Mapping.Value => ({
    map: { user_data: { map: { fbp: value } } },
  });

  it.each([
    ['settings alone', undefined, undefined, 's'],
    ['config.data over settings', 'c', undefined, 'c'],
    ['the rule over config.data', 'c', 'r', 'r'],
  ])('user_data merge order: %s', async (_, configValue, ruleValue, sent) => {
    let runs = 0;
    const { calls } = await push({
      settings: { ...settings, user_data: { fbp: { value: 's' } } },
      data: configValue
        ? fbp({
            fn: () => {
              runs += 1;
              return configValue;
            },
          })
        : undefined,
      mapping: {
        product: { view: ruleValue ? { data: fbp({ value: ruleValue }) } : {} },
      },
    });

    expect(JSON.parse(calls[0][1]).data[0].user_data.fbp).toBe(sent);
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

describe('Meta add to cart example', () => {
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
        meta: {
          code: destinationMeta,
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
