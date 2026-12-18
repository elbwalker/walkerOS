import type { WalkerOS, Collector } from '@walkeros/core';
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
import { destinationCriteo } from '..';
import { examples, schemas } from '../dev';
import { DEFAULT_URL } from '../config';

const { env } = examples;

describe('Server Destination Criteo', () => {
  let destination: Destination;
  let elb: WalkerOS.Elb;
  const partnerId = '12345';
  const callerId = 'CALLER_ABC';
  const mockSendServer = jest.fn();

  const testEnv = clone(env.push);
  testEnv.sendServer = mockSendServer;

  beforeEach(async () => {
    jest.clearAllMocks();

    mockSendServer.mockResolvedValue({
      data: 'OK',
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
      id: 'test-criteo',
    })) as Config;
  }

  test('init - missing partnerId throws', async () => {
    const mockCollector = {} as Collector.Instance;
    await expect(
      destination.init({
        config: {},
        collector: mockCollector,
        env: testEnv,
        logger: createMockLogger(),
        id: 'test-criteo',
      }),
    ).rejects.toThrow('Config settings partnerId, callerId missing');
  });

  test('init - missing callerId throws', async () => {
    const mockCollector = {} as Collector.Instance;
    await expect(
      destination.init({
        config: { settings: { partnerId } as Settings },
        collector: mockCollector,
        env: testEnv,
        logger: createMockLogger(),
        id: 'test-criteo',
      }),
    ).rejects.toThrow('Config settings callerId missing');
  });

  test('init - valid settings returns config with defaults', async () => {
    const config = await getConfig({ partnerId, callerId });
    expect(config).toEqual(
      expect.objectContaining({
        settings: {
          partnerId,
          callerId,
          siteType: 'd',
          url: DEFAULT_URL,
        },
      }),
    );
  });

  test('sends to default endpoint when url not overridden', async () => {
    const event = getEvent();
    const config: Config = { settings: { partnerId, callerId } };

    await destination.push(
      event,
      createMockContext({ config, env: testEnv, id: 'test-criteo' }),
    );

    expect(mockSendServer).toHaveBeenCalled();
    const [url, , options] = mockSendServer.mock.calls[0];
    expect(url).toBe(DEFAULT_URL);
    // Auth is in-body - no custom headers required.
    expect(options?.headers).toBeUndefined();
  });

  test('custom url setting overrides default endpoint', async () => {
    const event = getEvent();
    const customUrl = 'https://test.example.com/criteo/event';
    const config: Config = {
      settings: { partnerId, callerId, url: customUrl },
    };

    await destination.push(
      event,
      createMockContext({ config, env: testEnv, id: 'test-criteo' }),
    );

    const [url] = mockSendServer.mock.calls[0];
    expect(url).toBe(customUrl);
  });

  test('body includes version, account, and mapping_key', async () => {
    const event = getEvent();
    const config: Config = { settings: { partnerId, callerId } };

    await destination.push(
      event,
      createMockContext({ config, env: testEnv, id: 'test-criteo' }),
    );

    const body = JSON.parse(mockSendServer.mock.calls[0][1]);
    expect(body.version).toBe('walkeros_criteo_1.0.0');
    expect(body.account).toBe(partnerId);
    expect(body.id.mapping_key).toBe(callerId);
    expect(body.site_type).toBe('d');
  });

  test('body has events array with single event object', async () => {
    const event = getEvent();
    const config: Config = { settings: { partnerId, callerId } };

    await destination.push(
      event,
      createMockContext({ config, env: testEnv, id: 'test-criteo' }),
    );

    const body = JSON.parse(mockSendServer.mock.calls[0][1]);
    expect(Array.isArray(body.events)).toBe(true);
    expect(body.events).toHaveLength(1);
  });

  test('event includes timestamp in ISO 8601', async () => {
    const event = getEvent('page view', { timestamp: 1700000000000 });
    const config: Config = { settings: { partnerId, callerId } };

    await destination.push(
      event,
      createMockContext({ config, env: testEnv, id: 'test-criteo' }),
    );

    const body = JSON.parse(mockSendServer.mock.calls[0][1]);
    const iso = body.events[0].timestamp as string;
    expect(iso).toBe(new Date(1700000000000).toISOString());
    // Must be ISO 8601 with Z suffix
    expect(iso).toMatch(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d{3})?Z$/);
  });

  test('event name taken from rule.name when set, else event.name', async () => {
    const event = getEvent('order complete');
    const config: Config = { settings: { partnerId, callerId } };

    await destination.push(
      event,
      createMockContext({
        config,
        env: testEnv,
        id: 'test-criteo',
        rule: { name: 'trackTransaction' },
      }),
    );

    const body = JSON.parse(mockSendServer.mock.calls[0][1]);
    expect(body.events[0].event).toBe('trackTransaction');

    jest.clearAllMocks();
    mockSendServer.mockResolvedValue({ data: 'OK' });

    await destination.push(
      event,
      createMockContext({ config, env: testEnv, id: 'test-criteo' }),
    );

    const body2 = JSON.parse(mockSendServer.mock.calls[0][1]);
    expect(body2.events[0].event).toBe('order complete');
  });

  test('full_url taken from event.source.url', async () => {
    const event = getEvent('page view', {
      source: {
        type: 'browser',
        platform: 'web',
        url: 'https://example.com/page',
        referrer: 'https://example.com/prev',
      },
    });
    const config: Config = { settings: { partnerId, callerId } };

    await destination.push(
      event,
      createMockContext({ config, env: testEnv, id: 'test-criteo' }),
    );

    const body = JSON.parse(mockSendServer.mock.calls[0][1]);
    expect(body.full_url).toBe('https://example.com/page');
    expect(body.previous_url).toBe('https://example.com/prev');
  });

  test('user_data mapping resolves mapped_user_id and retailer_visitor_id', async () => {
    const event = getEvent('page view', {
      user: { id: 'user-123', device: 'device-456' },
    });
    const config: Config = {
      settings: {
        partnerId,
        callerId,
        user_data: {
          mapped_user_id: 'user.id',
          retailer_visitor_id: 'user.device',
        },
      },
    };

    await destination.push(
      event,
      createMockContext({ config, env: testEnv, id: 'test-criteo' }),
    );

    const body = JSON.parse(mockSendServer.mock.calls[0][1]);
    expect(body.id.mapped_user_id).toBe('user-123');
    expect(body.retailer_visitor_id).toBe('device-456');
  });

  test('country and language included when set', async () => {
    const event = getEvent();
    const config: Config = {
      settings: {
        partnerId,
        callerId,
        country: 'DE',
        language: 'de',
      },
    };

    await destination.push(
      event,
      createMockContext({ config, env: testEnv, id: 'test-criteo' }),
    );

    const body = JSON.parse(mockSendServer.mock.calls[0][1]);
    expect(body.country).toBe('DE');
    expect(body.language).toBe('de');
  });

  test('country and language absent when not set', async () => {
    const event = getEvent();
    const config: Config = { settings: { partnerId, callerId } };

    await destination.push(
      event,
      createMockContext({ config, env: testEnv, id: 'test-criteo' }),
    );

    const body = JSON.parse(mockSendServer.mock.calls[0][1]);
    expect(body.country).toBeUndefined();
    expect(body.language).toBeUndefined();
  });

  test('no Authorization header set (auth is in body)', async () => {
    const event = getEvent();
    const config: Config = { settings: { partnerId, callerId } };

    await destination.push(
      event,
      createMockContext({ config, env: testEnv, id: 'test-criteo' }),
    );

    const [, body, options] = mockSendServer.mock.calls[0];
    expect(typeof body).toBe('string');
    expect(options?.headers).toBeUndefined();
  });

  test('error response throws', async () => {
    mockSendServer.mockRejectedValue(
      new StepError('HTTP 401', { code: 'transport', status: 401 }),
    );

    const event = getEvent();
    const config: Config = { settings: { partnerId, callerId } };

    await expect(
      destination.push(
        event,
        createMockContext({ config, env: testEnv, id: 'test-criteo' }),
      ),
    ).rejects.toThrow();
  });

  test('environment customization via env.sendServer', async () => {
    const customSendServer = jest.fn();
    customSendServer.mockResolvedValue({ data: 'OK' });

    const customEnv = { sendServer: customSendServer };
    const event = getEvent();
    const config: Config = { settings: { partnerId, callerId } };

    await destination.push(
      event,
      createMockContext({ config, env: customEnv, id: 'test-criteo' }),
    );

    expect(customSendServer).toHaveBeenCalled();
    expect(mockSendServer).not.toHaveBeenCalled();
  });

  test('integration - init + push via startFlow', async () => {
    const dest = jest.requireActual('../').default;
    const event = getEvent('order complete', {
      timestamp: 1700000900000,
      data: { id: 'ORD-1', value: 100, currency: 'EUR' },
      nested: [
        {
          entity: 'product',
          data: { id: 'SKU-1', price: 50, quantity: 2 },
        },
      ],
      source: {
        type: 'browser',
        platform: 'web',
        url: 'https://example.com/checkout/complete',
      },
    });

    elb('walker destination', {
      code: { ...dest, env: testEnv },
      config: {
        settings: { partnerId, callerId },
        mapping: {
          order: {
            complete: {
              name: 'trackTransaction',
              data: {
                map: {
                  id: 'data.id',
                },
              },
            },
          },
        },
      },
    });

    await elb(event);

    expect(mockSendServer).toHaveBeenCalledTimes(1);
    const [url, bodyStr] = mockSendServer.mock.calls[0];
    expect(url).toBe(DEFAULT_URL);
    const body = JSON.parse(bodyStr);
    expect(body.events[0].event).toBe('trackTransaction');
    expect(body.events[0].id).toBe('ORD-1');
    expect(body.account).toBe(partnerId);
    expect(body.id.mapping_key).toBe(callerId);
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
          config: { settings: { partnerId, callerId } },
          env: testEnv,
          ingest,
        }),
      );
      expect(sent().ip).toBe('203.0.113.7');
      expect(sent().useragent).toBeDefined();
    });

    test('falls back to event.user.ip and userAgent', async () => {
      await destination.push(
        getEvent('entity action', {
          user: { id: 'us3r', ip: '198.51.100.2', userAgent: 'UA2' },
        }),
        createMockContext({
          config: { settings: { partnerId, callerId } },
          env: testEnv,
        }),
      );
      expect(sent().ip).toBe('198.51.100.2');
      expect(sent().useragent).toBeDefined();
    });

    test('sends neither when disabled with false', async () => {
      await destination.push(
        getEvent(),
        createMockContext({
          config: {
            settings: { partnerId, callerId, ip: false, userAgent: false },
          },
          env: testEnv,
          ingest,
        }),
      );
      expect(sent().ip).toBeUndefined();
      expect(sent().useragent).toBeUndefined();
    });

    test('lets an explicit ip setting win over the default', async () => {
      await destination.push(
        getEvent(),
        createMockContext({
          config: {
            settings: { partnerId, callerId, ip: { value: '10.0.0.1' } },
          },
          env: testEnv,
          ingest,
        }),
      );
      expect(sent().ip).toBe('10.0.0.1');
    });
  });
});

describe('Criteo user_data key table', () => {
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
        criteo: {
          code: destinationCriteo,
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
              return { data: 'OK' };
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
          'Criteo user data keys dropped, not in its key table: em',
        ),
        { step: 'destination.criteo', code: 'not-sent', event: 'form submit' },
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
