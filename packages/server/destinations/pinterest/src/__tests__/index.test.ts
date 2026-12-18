import type { WalkerOS, Collector, Mapping } from '@walkeros/core';
import type { Config, Destination, Rules, Settings } from '../types';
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
import { destinationPinterest } from '..';
import { examples, schemas } from '../dev';

const { env } = examples;

describe('Server Destination Pinterest', () => {
  let destination: Destination;
  let elb: WalkerOS.Elb;
  const accessToken = 's3cr3t';
  const adAccountId = '123456789';
  const mockSendServer = jest.fn();

  const testEnv = clone(env.push);
  testEnv.sendServer = mockSendServer;

  beforeEach(async () => {
    jest.clearAllMocks();

    mockSendServer.mockResolvedValue({
      data: {
        num_events_received: 1,
        num_events_processed: 1,
        events: [{ status: 'processed' }],
      },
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
      id: 'test-pinterest',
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
        id: 'test-pinterest',
      }),
    ).rejects.toThrow('Config settings accessToken, adAccountId missing');
    await expect(
      destination.init({
        config: { settings: { accessToken, adAccountId: '' } },
        collector: mockCollector,
        env: testEnv,
        logger: createMockLogger(),
        id: 'test-pinterest',
      }),
    ).rejects.toThrow('Config settings adAccountId missing');

    const config = await getConfig({ accessToken, adAccountId });
    expect(config).toEqual(
      expect.objectContaining({
        settings: { accessToken, adAccountId },
      }),
    );
  });

  test('test mode', async () => {
    const event = getEvent();
    const config: Config = {
      settings: { accessToken, adAccountId, test: true },
    };

    await destination.push(
      event,
      createMockContext({
        config,
        env: testEnv,
        id: 'test-pinterest',
      }),
    );

    expect(mockSendServer).toHaveBeenCalled();
    const url = mockSendServer.mock.calls[0][0];
    expect(url).toContain('?test=true');
  });

  test('endpoint construction', async () => {
    const event = getEvent();
    const config: Config = {
      settings: { accessToken, adAccountId },
    };

    await destination.push(
      event,
      createMockContext({
        config,
        env: testEnv,
        id: 'test-pinterest',
      }),
    );

    expect(mockSendServer).toHaveBeenCalled();
    const url = mockSendServer.mock.calls[0][0];
    expect(url).toBe(
      `https://api.pinterest.com/v5/ad_accounts/${adAccountId}/events`,
    );
  });

  test('authorization header', async () => {
    const event = getEvent();
    const config: Config = {
      settings: { accessToken, adAccountId },
    };

    await destination.push(
      event,
      createMockContext({
        config,
        env: testEnv,
        id: 'test-pinterest',
      }),
    );

    expect(mockSendServer).toHaveBeenCalled();
    const options = mockSendServer.mock.calls[0][2];
    expect(options).toEqual({
      headers: { Authorization: `Bearer ${accessToken}` },
    });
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
        pinterest: {
          code: destinationPinterest,
          config: { settings: { accessToken, adAccountId, user_data } },
          env: {
            sendServer: async (_url: string, body: string) => {
              bodies.push(body);
              return {
                data: {
                  num_events_received: 1,
                  num_events_processed: 1,
                  events: [{ status: 'processed' }],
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

    expect(result.ok).toBe(true);
    expect(bodies).toHaveLength(1);
    expect(bodies[0]).not.toContain('person@example.com');
    expect(bodies[0]).not.toContain('"email"');
    expect(errors).toEqual([
      [
        expect.stringContaining(
          'Pinterest user data keys dropped, not in its key table: email',
        ),
        {
          step: 'destination.pinterest',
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
    customSendServer.mockResolvedValue({ data: {} });

    const customEnv = { sendServer: customSendServer };
    const event = getEvent();
    const config: Config = {
      settings: { accessToken, adAccountId },
    };

    await destination.push(
      event,
      createMockContext({
        config,
        env: customEnv,
        id: 'test-pinterest',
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
      settings: { accessToken, adAccountId },
    };

    await expect(
      destination.push(
        event,
        createMockContext({
          config,
          env: testEnv,
          id: 'test-pinterest',
        }),
      ),
    ).rejects.toThrow();
  });

  test('partner_name', async () => {
    const event = getEvent();
    const config: Config = {
      settings: { accessToken, adAccountId, partner_name: 'ss-walkeros' },
    };

    await destination.push(
      event,
      createMockContext({
        config,
        env: testEnv,
        id: 'test-pinterest',
      }),
    );

    const requestBody = JSON.parse(mockSendServer.mock.calls[0][1]);
    expect(requestBody.data[0].partner_name).toBe('ss-walkeros');
  });

  test('userData merge', async () => {
    const event = getEvent();
    const config: Config = {
      settings: {
        adAccountId: '123456789',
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
    await elb(event);

    const requestBody = JSON.parse(mockSendServer.mock.calls[0][1]);
    expect(requestBody.data[0].user_data).toEqual({
      fn: expect.any(String), // from destination config data (hashed)
      external_id: [
        'cc8e27118413234d4297ed00a02711365312c79325df9b5b8f4199cbd0b96e7e',
        '9176e6f336dbdb4f99b0e45cbd7e41e0e2323812b236822842a61ffbd362ac8c',
      ], // from custom user_data (hashed)
      ph: expect.any(String), // from mapping (hashed)
    });
  });

  test('event checkout', async () => {
    const event = getEvent('order complete', {
      source: {
        type: 'browser',
        platform: 'web',
        url: 'https://shop.example.com/checkout',
      },
    });

    const config: Config = {
      settings: {
        adAccountId: '123456789',
        accessToken: 's3cr3t',
        user_data: {
          external_id: { set: ['user.device', 'user.session'] },
        },
      },
      mapping: {
        order: { complete: examples.step.checkout.mapping },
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
    expect(requestBody.data[0].event_name).toBe('checkout');
    expect(requestBody.data[0].event_time).toBe(event.timestamp / 1000);
    expect(requestBody.data[0].event_id).toBe(event.id);
    expect(requestBody.data[0].event_source_url).toBe(event.source.url);
    expect(requestBody.data[0].action_source).toBe('web');
    expect(requestBody.data[0].custom_data).toBeDefined();
    expect(requestBody.data[0].custom_data.order_id).toBe('0rd3r1d');
    expect(requestBody.data[0].custom_data.currency).toBe('EUR');
    expect(requestBody.data[0].custom_data.value).toBe('462');
    expect(requestBody.data[0].custom_data.contents).toEqual([
      {
        id: 'ers',
        item_name: 'Everyday Ruck Snack',
        item_price: 420,
        quantity: 1,
      },
      { id: 'cc', item_name: 'Cool Cap', item_price: 42, quantity: 1 },
    ]);
    expect(requestBody.data[0].custom_data.num_items).toBe(2);
  });

  describe('values outside the documented type', () => {
    // sha256('person@example.com')
    const EM =
      '542d240129883c019e106e3b1b2d3f3cb3537c43c425364de8e951d5a3083345';

    /** One order through a real collector under the rule checkout. */
    async function push(map: Mapping.Map) {
      const bodies: string[] = [];
      const warnings: unknown[] = [];
      const { collector } = await startFlow({
        logger: {
          level: 'WARN',
          handler: (level, message, context) => {
            if (level === Logger.Level.WARN) warnings.push([message, context]);
          },
        },
        destinations: {
          pinterest: {
            code: destinationPinterest,
            config: {
              settings: { accessToken, adAccountId },
              mapping: {
                order: { complete: { name: 'checkout', data: { map } } },
              },
            },
            env: {
              sendServer: async (_url: string, body: string) => {
                bodies.push(body);
                return { data: { events: [{ status: 'processed' }] } };
              },
            },
          },
        },
      });
      const result = await collector.push(
        getEvent('order complete', {
          data: { id: 'ORD-300', value: 249.99, currency: 'EUR' },
          nested: [
            { entity: 'product', data: { id: 'SKU-A1', price: 129.99 } },
          ],
          user: { email: 'person@example.com' },
        }),
      );
      expect(result.ok).toBe(true);
      return { sent: JSON.parse(bodies[0]).data[0], warnings };
    }

    it.each<[string, Mapping.Map, Record<string, unknown>, string | undefined]>(
      [
        [
          'em as a string',
          { user_data: { map: { em: 'user.email' } } },
          { user_data: { em: EM } },
          'em (not a list)',
        ],
        [
          'value as a number',
          { custom_data: { map: { value: 'data.value' } } },
          { custom_data: { value: 249.99 } },
          'value (not a string)',
        ],
        [
          'predicted_ltv as a number',
          { custom_data: { map: { predicted_ltv: 'data.value' } } },
          { custom_data: { predicted_ltv: 249.99 } },
          'predicted_ltv (not a string)',
        ],
        [
          'an item_price as a number',
          {
            custom_data: {
              map: {
                contents: {
                  loop: ['nested', { map: { item_price: 'data.price' } }],
                },
              },
            },
          },
          { custom_data: { contents: [{ item_price: 129.99 }] } },
          'contents[].item_price (not a string)',
        ],
        [
          'a list and a string',
          {
            user_data: { map: { em: { set: ['user.email'] } } },
            custom_data: { map: { value: { value: '249.99' } } },
          },
          { user_data: { em: [EM] }, custom_data: { value: '249.99' } },
          undefined,
        ],
      ],
    )(
      'sends %s as mapped and names it in one WARN',
      async (_, map, expected, named) => {
        const { sent, warnings } = await push(map);

        expect(sent).toMatchObject(expected);
        expect(warnings).toEqual(
          named
            ? [
                [
                  expect.stringContaining(named),
                  expect.objectContaining({
                    step: 'destination.pinterest',
                    code: 'mapping',
                  }),
                ],
              ]
            : [],
        );
        expect(JSON.stringify(warnings)).not.toMatch(/person|249/);
      },
    );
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
          config: { settings: { accessToken, adAccountId } },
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
          config: { settings: { accessToken, adAccountId } },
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
            settings: { accessToken, adAccountId, ip: false, userAgent: false },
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
            settings: { accessToken, adAccountId },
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
