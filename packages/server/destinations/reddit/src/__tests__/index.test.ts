import type {
  WalkerOS,
  Collector,
  Destination as CoreDestination,
  Mapping,
} from '@walkeros/core';
import type { Config, Destination, Env, Rules, Settings } from '../types';
import {
  clone,
  createEvent,
  createIngest,
  getEvent,
  createMockContext,
  createMockLogger,
  Logger,
  StepError,
} from '@walkeros/core';
import { startFlow } from '@walkeros/collector';
import { destinationReddit } from '..';
import { examples, schemas } from '../dev';

const { env } = examples;

describe('Server Destination Reddit', () => {
  let destination: Destination;
  let elb: WalkerOS.Elb;
  const accessToken = 's3cr3t';
  const pixelId = 'a2_abcdef123456';
  const mockSendServer = jest.fn();

  const testEnv = clone(env.push);
  testEnv.sendServer = mockSendServer;

  beforeEach(async () => {
    jest.clearAllMocks();

    mockSendServer.mockResolvedValue({
      data: { message: 'Successfully processed 1 conversion events.' },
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
      id: 'test-reddit',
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
        id: 'test-reddit',
      }),
    ).rejects.toThrow('Config settings accessToken, pixelId missing');
    await expect(
      destination.init({
        config: { settings: { accessToken, pixelId: '' } },
        collector: mockCollector,
        env: testEnv,
        logger: createMockLogger(),
        id: 'test-reddit',
      }),
    ).rejects.toThrow('Config settings pixelId missing');

    const config = await getConfig({ accessToken, pixelId });
    expect(config).toEqual(
      expect.objectContaining({
        settings: { accessToken, pixelId },
      }),
    );
  });

  test('test mode in body (not URL)', async () => {
    const event = getEvent();
    const config: Config = {
      settings: { accessToken, pixelId, test_mode: true },
    };

    await destination.push(
      event,
      createMockContext({
        config,
        env: testEnv,
        id: 'test-reddit',
      }),
    );

    expect(mockSendServer).toHaveBeenCalled();
    const url = mockSendServer.mock.calls[0][0];
    expect(url).not.toContain('test_mode');
    const requestBody = JSON.parse(mockSendServer.mock.calls[0][1]);
    expect(requestBody.test_mode).toBe(true);
  });

  test('endpoint construction', async () => {
    const event = getEvent();
    const config: Config = {
      settings: { accessToken, pixelId },
    };

    await destination.push(
      event,
      createMockContext({
        config,
        env: testEnv,
        id: 'test-reddit',
      }),
    );

    expect(mockSendServer).toHaveBeenCalled();
    const url = mockSendServer.mock.calls[0][0];
    expect(url).toBe(
      `https://ads-api.reddit.com/api/v2.0/conversions/events/${pixelId}`,
    );
  });

  test('authorization header', async () => {
    const event = getEvent();
    const config: Config = {
      settings: { accessToken, pixelId },
    };

    await destination.push(
      event,
      createMockContext({
        config,
        env: testEnv,
        id: 'test-reddit',
      }),
    );

    expect(mockSendServer).toHaveBeenCalled();
    const options = mockSendServer.mock.calls[0][2];
    expect(options).toEqual({
      headers: { Authorization: `Bearer ${accessToken}` },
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
        id: 'test-reddit',
      }),
    );

    expect(customSendServer).toHaveBeenCalled();
    expect(mockSendServer).not.toHaveBeenCalled();
  });

  test('error', async () => {
    mockSendServer.mockRejectedValue(
      new StepError('HTTP 400', { code: 'transport', status: 400 }),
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
          id: 'test-reddit',
        }),
      ),
    ).rejects.toThrow();
  });

  test('event_type standard tracking_type', async () => {
    const event = getEvent();
    const config: Config = {
      settings: { accessToken, pixelId },
      mapping: {
        entity: { action: { name: 'Purchase' } },
      } as Rules,
    };

    const { elb } = await startFlow();
    const destinationWithEnv = { ...destination, env: testEnv };
    await elb('walker destination', {
      code: destinationWithEnv,
      config: config,
    });
    await elb(event);

    const requestBody = JSON.parse(mockSendServer.mock.calls[0][1]);
    expect(requestBody.events[0].event_type).toEqual({
      tracking_type: 'Purchase',
    });
  });

  test('event_type custom tracking_type', async () => {
    const event = getEvent();
    const config: Config = {
      settings: { accessToken, pixelId },
      mapping: {
        entity: { action: { name: 'my_custom_event' } },
      } as Rules,
    };

    const { elb } = await startFlow();
    const destinationWithEnv = { ...destination, env: testEnv };
    await elb('walker destination', {
      code: destinationWithEnv,
      config: config,
    });
    await elb(event);

    const requestBody = JSON.parse(mockSendServer.mock.calls[0][1]);
    expect(requestBody.events[0].event_type).toEqual({
      tracking_type: 'Custom',
      custom_event_name: 'my_custom_event',
    });
  });

  test('timestamp format (ISO 8601 + epoch ms)', async () => {
    const event = getEvent();
    const config: Config = {
      settings: { accessToken, pixelId },
    };

    await destination.push(
      event,
      createMockContext({
        config,
        env: testEnv,
        id: 'test-reddit',
      }),
    );

    const requestBody = JSON.parse(mockSendServer.mock.calls[0][1]);
    expect(requestBody.events[0].event_at).toBe(
      new Date(event.timestamp!).toISOString(),
    );
    expect(requestBody.events[0].event_at_ms).toBe(event.timestamp);
  });

  test('conversion_id from event.id', async () => {
    const event = getEvent();
    const config: Config = {
      settings: { accessToken, pixelId },
    };

    await destination.push(
      event,
      createMockContext({
        config,
        env: testEnv,
        id: 'test-reddit',
      }),
    );

    const requestBody = JSON.parse(mockSendServer.mock.calls[0][1]);
    expect(requestBody.events[0].event_metadata.conversion_id).toBe(event.id);
  });

  test('v2.0 payload structure', async () => {
    const event = getEvent();
    const config: Config = {
      settings: { accessToken, pixelId },
    };

    await destination.push(
      event,
      createMockContext({
        config,
        env: testEnv,
        id: 'test-reddit',
      }),
    );

    const requestBody = JSON.parse(mockSendServer.mock.calls[0][1]);
    // v2.0 body: events at the top level, no v3 data envelope
    expect(requestBody).not.toHaveProperty('data');
    expect(Array.isArray(requestBody.events)).toBe(true);
    expect(requestBody.events).toHaveLength(1);
  });

  test('userData merge', async () => {
    const event = getEvent();
    const config: Config = {
      settings: {
        accessToken,
        pixelId,
        user_data: {
          external_id: 'user.device',
        },
      },
      data: {
        map: {
          user: {
            map: {
              email: { value: 'config@example.com' },
            },
          },
        },
      },
      mapping: {
        entity: {
          action: {
            data: {
              map: {
                user: {
                  map: {
                    aaid: { value: 'mapping-aaid' },
                  },
                },
              },
            },
          },
        },
      },
    };

    const { elb } = await startFlow();
    const destinationWithEnv = { ...destination, env: testEnv };
    await elb('walker destination', {
      code: destinationWithEnv,
      config: config,
    });
    await elb(event);

    const requestBody = JSON.parse(mockSendServer.mock.calls[0][1]);
    const user = requestBody.events[0].user;
    // All three sources of user data are merged (email, external_id, aaid are hashed)
    expect(user.email).toEqual(expect.any(String));
    expect(user.external_id).toEqual(expect.any(String));
    expect(user.aaid).toEqual(expect.any(String));
  });

  test('event purchase', async () => {
    const event = getEvent('order complete');

    const config: Config = {
      settings: { accessToken, pixelId },
      mapping: {
        order: { complete: examples.step.purchase.mapping },
      } as Rules,
    };

    const { elb } = await startFlow();
    const destinationWithEnv = { ...destination, env: testEnv };
    await elb('walker destination', {
      code: destinationWithEnv,
      config: config,
    });
    const result = await elb(event);

    expect(result.done).toBeDefined();
    expect(Object.keys(result.done!)).toHaveLength(1);
    const requestBody = JSON.parse(mockSendServer.mock.calls[0][1]);
    const capiEvent = requestBody.events[0];
    expect(capiEvent.event_type.tracking_type).toBe('Purchase');
    expect(capiEvent.event_at).toBe(new Date(event.timestamp!).toISOString());
    expect(capiEvent.event_at_ms).toBe(event.timestamp);
    expect(capiEvent.event_metadata.conversion_id).toBe(event.data.id);
    expect(capiEvent.event_metadata.currency).toBe('EUR');
    expect(capiEvent.event_metadata.value_decimal).toBe(462);
    expect(capiEvent.event_metadata.item_count).toBe(2);
    expect(capiEvent.event_metadata.products).toEqual([
      { id: 'ers', name: 'Everyday Ruck Snack', category: 'uncategorized' },
      { id: 'cc', name: 'Cool Cap', category: 'uncategorized' },
    ]);
  });

  describe('client IP and user agent auto-fill', () => {
    const ingest = {
      ...createIngest('test'),
      ip: '203.0.113.7',
      userAgent: 'Mozilla/5.0 test',
    };
    const sent = () => JSON.parse(mockSendServer.mock.calls[0][1]);
    // sha256('203.0.113.7'), sha256('198.51.100.2') and sha256('10.0.0.1')
    const hashedIp = {
      ingest:
        'fec52565aa0cf18f57d7cf5b3ac728503b8992d2d6f7d46da1d1201090902b02',
      event: '8c9bbd8a13b8a1f9016d2b64ef226bfdca4945918f299b5a34141013b8ae8ecc',
      mapped:
        'f5047344122f0dee9974ba6761e61c6b8649e1f3968d13a635ebbf7be53a3a0d',
    };

    test('fills client IP and user agent from ingest by default', async () => {
      await destination.push(
        getEvent(),
        createMockContext({
          config: { settings: { accessToken, pixelId } },
          env: testEnv,
          ingest,
        }),
      );
      expect(sent().events[0].user.ip_address).toBe(hashedIp.ingest);
      expect(sent().events[0].user.user_agent).toBe('Mozilla/5.0 test');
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
      expect(sent().events[0].user.ip_address).toBe(hashedIp.event);
      expect(sent().events[0].user.user_agent).toBe('UA2');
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
      expect(sent().events[0].user.ip_address).toBeUndefined();
      expect(sent().events[0].user.user_agent).toBeUndefined();
    });

    test('lets an explicitly mapped value win', async () => {
      await destination.push(
        getEvent(),
        createMockContext({
          config: { settings: { accessToken, pixelId } },
          rule: {
            data: {
              map: { user: { map: { ip_address: { value: '10.0.0.1' } } } },
            },
          },
          data: { user: { ip_address: '10.0.0.1' } },
          env: testEnv,
          ingest,
        }),
      );
      expect(sent().events[0].user.ip_address).toBe(hashedIp.mapped);
    });
  });
});

describe('Reddit request and answer', () => {
  const settings: Settings = { accessToken: 's3cr3t', pixelId: 'a2_abcdef' };

  /**
   * One page view through a real collector, with Reddit answering `answer`:
   * the result, the event sent and the WARN and ERROR lines.
   */
  async function push(
    answer: unknown,
    extra: Partial<Settings> = {},
    mapping?: Rules,
  ) {
    const bodies: string[] = [];
    const lines: unknown[] = [];
    const env: Env = {
      sendServer: async (_url, body) => {
        bodies.push(String(body));
        return { data: answer };
      },
    };
    const { collector } = await startFlow({
      logger: {
        level: Logger.Level.WARN,
        handler: (level, message, context) =>
          lines.push([level, message, context]),
      },
      destinations: {
        reddit: {
          code: destinationReddit,
          config: { settings: { ...settings, ...extra }, mapping },
          env,
        },
      },
    });
    const result = await collector.push(getEvent('page view'));
    await collector.command('shutdown');
    return { result, event: JSON.parse(bodies[0]).events[0], lines };
  }

  const processed = { message: 'Successfully processed 1 conversion events.' };

  it('sends the action_source setting per event', async () => {
    const { event } = await push(processed, { action_source: 'OTHER' });
    expect(event.action_source).toBe('OTHER');
  });

  it.each<[string, unknown, Partial<Settings>, string | undefined]>([
    ['one processed event is delivered', processed, {}, undefined],
    [
      'one event validated in test mode is delivered',
      {
        message:
          'In test mode. 1 conversion events were validated but not processed.',
      },
      { test_mode: true },
      undefined,
    ],
    [
      'no processed event fails',
      { message: 'Successfully processed 0 conversion events.' },
      {},
      'transport',
    ],
    [
      'a message without a count fails',
      { message: 'Request received' },
      {},
      'transport',
    ],
  ])('%s', async (_, answer, extra, failed) => {
    const { result } = await push(answer, extra);
    expect(result.failed?.reddit?.reason).toEqual(
      failed
        ? expect.objectContaining({ code: failed, retryable: false })
        : undefined,
    );
  });

  it.each([[{}], [''], [{ success: true }]])(
    'counts a 2xx answer without a message as delivered and reports it at ERROR: %j',
    async (answer) => {
      const { result, lines } = await push(answer);
      expect(result.ok).toBe(true);
      expect(lines).toEqual([
        [
          Logger.Level.ERROR,
          expect.stringContaining('Reddit answered without a processed count'),
          {
            step: 'destination.reddit',
            code: 'unconfirmed',
            event: 'page view',
          },
        ],
      ]);
    },
  );

  it('sends click_id and event_metadata of another type as mapped with one WARN line', async () => {
    const { result, event, lines } = await push(
      processed,
      {},
      {
        page: {
          view: {
            name: 'PageVisit',
            data: {
              map: {
                click_id: { value: 12345 },
                event_metadata: { value: 'EUR' },
              },
            },
          },
        },
      },
    );
    expect(result.ok).toBe(true);
    expect(event).toMatchObject({ click_id: 12345, event_metadata: 'EUR' });
    expect(lines).toEqual([
      [
        Logger.Level.WARN,
        expect.stringContaining(
          'Reddit sent as mapped: click_id (not text), event_metadata (not an object)',
        ),
        { step: 'destination.reddit', code: 'mapping', event: 'PageVisit' },
      ],
    ]);
  });

  it('keeps the conversion_id and sends no click_id when both are mapped empty', async () => {
    const { event, lines } = await push(
      processed,
      {},
      {
        page: {
          view: {
            data: {
              map: { click_id: { value: ' ' }, event_metadata: { value: '' } },
            },
          },
        },
      },
    );
    expect(event).not.toHaveProperty('click_id');
    expect(event.event_metadata).toEqual({
      conversion_id: getEvent('page view').id,
    });
    expect(lines).toEqual([]);
  });

  it.each([
    ['page view', 'PageVisit'],
    ['product view', 'ViewContent'],
    ['search submit', 'Search'],
    ['product add', 'AddToCart'],
    ['product wishlist', 'AddToWishlist'],
    ['order complete', 'Purchase'],
    ['form submit', 'Lead'],
    ['user signup', 'SignUp'],
  ])('the quick start sends %s as %s', async (name, tracking_type) => {
    const sendServer = jest.fn(examples.env.push.sendServer);
    // As published: the minimal example's config is not typed for this package.
    const destinations: CoreDestination.InitDestinations = {
      reddit: {
        code: destinationReddit,
        config: {
          ...examples.minimal.config,
          settings: examples.minimal.settings,
        },
        env: { sendServer },
      },
    };
    const { collector } = await startFlow({ destinations });
    await collector.push(createEvent({ name, consent: { marketing: true } }));
    await collector.command('shutdown');

    const { events } = JSON.parse(String(sendServer.mock.calls[0][1]));
    expect(events[0].event_type).toEqual({ tracking_type });
    // sha256('us3r')
    expect(events[0].user.external_id).toBe(
      '273f9a3cb7d30a28b5e1a1040f4f0becae0bb574fab1f05e5653e78e93d2eb69',
    );
  });
});

describe('Reddit user key table', () => {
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
        reddit: {
          code: destinationReddit,
          config,
          env: {
            sendServer: async (_url: string, body: string) => {
              bodies.push(body);
              return {
                data: {
                  message: 'Successfully processed 1 conversion events.',
                },
              };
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
    pixelId: 'a2_abcdef',
    ip: false,
    userAgent: false,
  };

  it('drops a user key outside its key table and reports it once at ERROR', async () => {
    // A flow file is not type-checked: its user_data can hold any key.
    const user_data: Record<string, string> = { em: 'user.email' };
    const { body, errors } = await push({
      settings: { ...settings, user_data },
    });

    expect(body).not.toContain('person@example.com');
    expect(body).not.toContain('"em"');
    expect(errors).toEqual([
      [
        expect.stringContaining(
          'Reddit user data keys dropped, not in its key table: em',
        ),
        { step: 'destination.reddit', code: 'not-sent', event: 'form submit' },
      ],
    ]);
  });

  it('reads a user_data object in the data as the user and hashes it', async () => {
    const { body, errors } = await push({
      settings,
      data: { map: { user_data: { map: { email: 'user.email' } } } },
    });
    const event = JSON.parse(body).events[0];

    expect(body).not.toContain('person@example.com');
    expect(event.user_data).toBeUndefined();
    // sha256('person@example.com')
    expect(event.user).toEqual({
      email: '542d240129883c019e106e3b1b2d3f3cb3537c43c425364de8e951d5a3083345',
    });
    expect(errors).toEqual([]);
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

describe('Reddit user_data order and rule data', () => {
  const settings: Settings = { accessToken: 's3cr3t', pixelId: 'a2_abcdef' };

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
        reddit: {
          code: destinationReddit,
          config,
          env: {
            sendServer: async (url: string, body: string) => {
              calls.push([url, body]);
              return {
                data: {
                  message: 'Successfully processed 1 conversion events.',
                },
              };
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

  const uuid = (value: Mapping.Value): Mapping.Value => ({
    map: { user_data: { map: { uuid: value } } },
  });

  it.each([
    ['settings alone', undefined, undefined, 's'],
    ['config.data over settings', 'c', undefined, 'c'],
    ['the rule over config.data', 'c', 'r', 'r'],
  ])('user_data merge order: %s', async (_, configValue, ruleValue, sent) => {
    let runs = 0;
    const { calls } = await push({
      settings: { ...settings, user_data: { uuid: { value: 's' } } },
      data: configValue
        ? uuid({
            fn: () => {
              runs += 1;
              return configValue;
            },
          })
        : undefined,
      mapping: {
        product: {
          view: ruleValue ? { data: uuid({ value: ruleValue }) } : {},
        },
      },
    });

    expect(JSON.parse(calls[0][1]).events[0].user.uuid).toBe(sent);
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

describe('Reddit protection fields', () => {
  /** One page view with these user parameters: its failure and the users sent. */
  async function push(user_data: Settings['user_data']) {
    const users: unknown[] = [];
    const { collector } = await startFlow({
      destinations: {
        reddit: {
          code: destinationReddit,
          config: {
            settings: {
              accessToken: 's3cr3t',
              pixelId: 'a2_abcdef',
              ip: false,
              userAgent: false,
              user_data,
            },
          },
          env: {
            sendServer: async (_url: string, body: string) => {
              users.push(JSON.parse(body).events[0].user);
              return {
                data: {
                  message: 'Successfully processed 1 conversion events.',
                },
              };
            },
          },
        },
      },
    });
    const result = await collector.push(getEvent('page view'));
    return { reason: result.failed?.reddit?.reason, users };
  }

  it.each<[string, Mapping.Value]>([
    ['opt_out', { value: 'yes' }],
    ['data_processing_options', { value: 'LDU' }],
    ['data_processing_options', { map: { modes: { value: 'LDU' } } }],
  ])('fails %s of another type before the send', async (field, value) => {
    const { reason, users } = await push({ [field]: value });

    expect(users).toEqual([]);
    expect(reason).toMatchObject({ code: 'mapping', retryable: false });
    expect(reason?.message).toContain(field);
    expect(reason?.message).not.toMatch(/yes|LDU/);
  });

  it('sends both in their documented type', async () => {
    const { reason, users } = await push({
      opt_out: { value: true },
      data_processing_options: { map: { modes: { set: [{ value: 'LDU' }] } } },
    });

    expect(reason).toBeUndefined();
    expect(users).toEqual([
      { opt_out: true, data_processing_options: { modes: ['LDU'] } },
    ]);
  });
});

describe('Reddit event root', () => {
  /** One page view mapped by `map`: the result, the events sent and the ERROR lines. */
  async function push(map: Mapping.Map) {
    const events: unknown[] = [];
    const errors: unknown[] = [];
    const { collector } = await startFlow({
      logger: {
        handler: (level, message, context) => {
          if (level === Logger.Level.ERROR) errors.push([message, context]);
        },
      },
      destinations: {
        reddit: {
          code: destinationReddit,
          config: {
            settings: {
              accessToken: 's3cr3t',
              pixelId: 'a2_abcdef',
              ip: false,
              userAgent: false,
            },
            mapping: { page: { view: { data: { map } } } },
          },
          env: {
            sendServer: async (_url: string, body: string) => {
              events.push(JSON.parse(body).events[0]);
              return {
                data: {
                  message: 'Successfully processed 1 conversion events.',
                },
              };
            },
          },
        },
      },
    });
    const result = await collector.push(
      getEvent('page view', {
        id: 'ev3nt',
        timestamp: 1700000000000,
        user: { email: 'person@example.com', phone: '+4917012345' },
      }),
    );
    return { result, events, errors };
  }

  it('leaves out mapped keys Reddit does not define at the event and names them in one ERROR line', async () => {
    const { result, events, errors } = await push({
      email: 'user.email',
      phone: 'user.phone',
      opt_out: { value: 'yes' },
      user: { map: { em: 'user.email' } },
    });

    expect(result.ok).toBe(true);
    expect(events).toEqual([
      {
        event_at: '2023-11-14T22:13:20.000Z',
        event_at_ms: 1700000000000,
        event_type: { tracking_type: 'Custom', custom_event_name: 'page view' },
        user: {},
        event_metadata: { conversion_id: 'ev3nt' },
      },
    ]);
    expect(errors).toEqual([
      [
        'Reddit user data keys dropped, not in its key table: em. Reddit event keys email, phone, opt_out left out: map business data under event_metadata, and identity, opt_out and data_processing_options under user',
        { step: 'destination.reddit', code: 'not-sent', event: 'page view' },
      ],
    ]);
  });

  it('sends every event field Reddit documents', async () => {
    const fields = {
      click_id: 'cl1ck',
      event_at: '2023-11-14T22:13:21.000Z',
      event_at_ms: 1700000001000,
      event_type: { tracking_type: 'Lead' },
      action_source: 'APP',
      event_metadata: { conversion_id: 'l3ad', value_decimal: 12.5 },
      user: { opt_out: true },
    };
    const { events, errors } = await push(
      Object.fromEntries(
        Object.entries(fields).map(([key, value]) => [key, { value }]),
      ),
    );

    expect(events).toEqual([fields]);
    expect(errors).toEqual([]);
  });
});
