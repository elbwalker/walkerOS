import { createHash } from 'node:crypto';
import type { Collector, Mapping, WalkerOS } from '@walkeros/core';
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
      data: { errors: [], warnings: [] },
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
    mockSendServer.mockResolvedValue({ data: { errors: [], warnings: [] } });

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
    customSendServer.mockResolvedValue({ data: { errors: [], warnings: [] } });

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
      expect(sent().user_agent).toBeDefined();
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
      expect(sent().user_agent).toBeDefined();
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
      expect(sent().user_agent).toBeUndefined();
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
              return { data: { errors: [], warnings: [] } };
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

describe("Criteo's S2S body and answers", () => {
  const WINDOWS =
    'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36';
  const IPHONE =
    'Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Mobile/15E148 Safari/604.1';
  const IPAD =
    'Mozilla/5.0 (iPad; CPU OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Mobile/15E148 Safari/604.1';

  interface Run {
    settings?: Partial<Settings>;
    map?: Mapping.Map;
    userAgent?: string;
    answer?: unknown;
  }

  /** One product view through a real collector: the body, the result, the lines. */
  async function run({
    settings,
    map = {},
    userAgent = WINDOWS,
    answer = { errors: [], warnings: [] },
  }: Run) {
    const bodies: Record<string, unknown>[] = [];
    const logs: { level: Level; message: string }[] = [];
    const rule: Rule = { name: 'viewItem', data: { map } };
    const { collector } = await startFlow({
      logger: {
        handler: (level, message) => void logs.push({ level, message }),
        level: 'DEBUG',
      },
      destinations: {
        criteo: {
          code: destinationCriteo,
          config: {
            settings: {
              partnerId: '12345',
              callerId: 'CALLER_ID',
              ...settings,
            },
            mapping: { product: { view: rule } },
          },
          env: {
            sendServer: async (_url: string, body: string) => {
              bodies.push(JSON.parse(body));
              return { data: answer };
            },
          },
        },
      },
    });
    const result = await collector.push(
      getEvent('product view', {
        data: { id: 'SKU-C3', currency: 'EUR' },
        user: { email: 'person@example.com' },
        globals: { criteo_gum_id: 'gum-1' },
      }),
      { ingest: { ...createIngest('express'), userAgent } },
    );
    const lines = (level: Level) =>
      logs.filter((line) => line.level === level).map(({ message }) => message);
    return { body: bodies[0], result, lines };
  }

  const event = (fields: object) => ({
    events: [{ event: 'viewItem', timestamp: expect.any(String), ...fields }],
  });

  it.each<[string, Run, object, string[], string[]]>([
    [
      'a Windows agent',
      { userAgent: WINDOWS },
      { user_agent: WINDOWS, site_type: 'd' },
      [],
      [],
    ],
    [
      'an iPhone agent',
      { userAgent: IPHONE },
      { user_agent: IPHONE, site_type: 'm' },
      [],
      [],
    ],
    [
      'an iPad agent',
      { userAgent: IPAD },
      { user_agent: IPAD, site_type: 't' },
      [],
      [],
    ],
    [
      'the siteType setting over the agent',
      { userAgent: WINDOWS, settings: { siteType: 'm' } },
      { user_agent: WINDOWS, site_type: 'm' },
      [],
      [],
    ],
    [
      'a mapped user agent',
      { settings: { user_data: { user_agent: { value: IPAD } } } },
      { user_agent: IPAD, site_type: 't' },
      [],
      [],
    ],
    [
      'a product ID as item',
      { map: { item: 'data.id' } },
      event({ item: 'SKU-C3' }),
      [],
      [],
    ],
    [
      'a list of product IDs as item',
      { map: { item: { fn: () => ['a', 'b', 'c'] } } },
      event({ item: ['a', 'b', 'c'] }),
      [],
      [],
    ],
    [
      'currency, category and keywords',
      {
        map: {
          currency: 'data.currency',
          category: { value: 'shoes' },
          keywords: { value: 'blue shirt' },
        },
      },
      event({ currency: 'EUR', category: 'shoes', keywords: 'blue shirt' }),
      [],
      [],
    ],
    [
      'the travel and store fields',
      {
        map: {
          timestamp: { value: '2026-12-21T10:00:00Z' },
          checkin_date: { value: '2026-12-24' },
          checkout_date: { value: '2026-12-27' },
          nbra: { value: 2 },
          nbrc: { value: 1 },
          nbri: { value: 0 },
          nbrr: { value: 1 },
          store_id: { fn: () => ['A734Gd87', 'A734Gd897'] },
          delivery: { value: 'store' },
          user_segment: { value: 19 },
        },
      },
      event({
        timestamp: '2026-12-21T10:00:00Z',
        checkin_date: '2026-12-24',
        checkout_date: '2026-12-27',
        nbra: 2,
        nbrc: 1,
        nbri: 0,
        nbrr: 1,
        store_id: ['A734Gd87', 'A734Gd897'],
        delivery: 'store',
        user_segment: 19,
      }),
      [],
      [],
    ],
    [
      'a nested entity without a product ID left out',
      {
        map: {
          item: {
            fn: () => [
              { id: 'SKU-1', price: 12.5, quantity: 1 },
              { quantity: 1 },
            ],
          },
        },
      },
      event({ item: [{ id: 'SKU-1', price: 12.5, quantity: 1 }] }),
      ["Criteo fields not in Criteo's S2S reference: item.id, item.price"],
      [],
    ],
    [
      'products as mapped when none has an ID',
      { map: { item: { fn: () => [{ price: 12.5, quantity: 1 }] } } },
      event({ item: [{ price: 12.5, quantity: 1 }] }),
      ["Criteo fields not in Criteo's S2S reference: item.id"],
      [],
    ],
    [
      'values off its reference',
      {
        settings: {
          user_data: {
            retailer_visitor_id: { fn: () => ['v1', 'v2'] },
          },
        },
        map: {
          deduplication_page_view_id: { value: 'pv-1' },
          item: { fn: () => [{ id: 'SKU-1', price: '12,50', quantity: '2' }] },
        },
      },
      {
        retailer_visitor_id: ['v1', 'v2'],
        ...event({ item: [{ id: 'SKU-1', price: '12,50', quantity: '2' }] }),
      },
      [
        "Criteo fields not in Criteo's S2S reference: item.price, retailer_visitor_id",
      ],
      ['Criteo event keys deduplication_page_view_id left out'],
    ],
  ])(
    'builds the S2S body: %s',
    async (_, input, expected, warnings, errors) => {
      const { body, result, lines } = await run(input);

      expect(result.ok).toBe(true);
      expect(body).toMatchObject(expected);
      expect(body).not.toHaveProperty('useragent');
      expect(JSON.stringify(body)).not.toContain('deduplication');
      expect(lines(Level.WARN)).toEqual(
        warnings.map((line) => expect.stringContaining(line)),
      );
      expect(lines(Level.ERROR)).toEqual(
        errors.map((line) => expect.stringContaining(line)),
      );
    },
  );

  it('names a data key and a user key it does not send in one ERROR line', async () => {
    // A flow file is not type-checked: its user_data can hold any key.
    const user_data: Record<string, string> = { em: 'user.email' };
    const { lines } = await run({
      settings: { user_data },
      map: { other: 'data.id' },
    });

    expect(lines(Level.ERROR)).toEqual([
      expect.stringContaining(
        'Criteo user data keys dropped, not in its key table: em. Criteo event keys other left out',
      ),
    ]);
  });

  // md5, sha256 and sha256(md5) of 'person@example.com'
  const digests = {
    md5: '7de8517bce4457e8390aa4006a1880fb',
    sha256: '542d240129883c019e106e3b1b2d3f3cb3537c43c425364de8e951d5a3083345',
    sha256_md5: createHash('sha256')
      .update('7de8517bce4457e8390aa4006a1880fb')
      .digest('hex'),
  };
  const alternate = Object.entries(digests).map(([hash_method, value]) => ({
    type: 'email',
    hash_method,
    value,
  }));
  const gum = 'globals.criteo_gum_id';
  const mapping_key = 'CALLER_ID';

  it.each<
    [string, Partial<Settings>, Record<string, unknown>, unknown[] | undefined]
  >([
    [
      'the GUM ID and an email',
      { user_data: { mapped_user_id: gum, email: 'user.email' } },
      { mapping_key, mapped_user_id: 'gum-1' },
      alternate,
    ],
    [
      'the GUM ID and an email digest',
      {
        user_data: { mapped_user_id: gum, email: { value: digests.sha256 } },
        doNotHash: ['email'],
      },
      { mapping_key, mapped_user_id: 'gum-1' },
      [alternate[1]],
    ],
    [
      'an email only',
      { user_data: { email: 'user.email' } },
      { mapping_key, email: digests },
      undefined,
    ],
    [
      'an empty GUM ID and an email',
      { user_data: { mapped_user_id: { value: '' }, email: 'user.email' } },
      { mapping_key, email: digests },
      undefined,
    ],
    [
      'the GUM ID only',
      { user_data: { mapped_user_id: gum } },
      { mapping_key, mapped_user_id: 'gum-1' },
      undefined,
    ],
  ])(
    "places the email by Criteo's identifier rule (%s)",
    async (_, settings, id, alternate_ids) => {
      const { body } = await run({ settings });

      expect(body.id).toEqual(id);
      expect(body.alternate_ids).toEqual(alternate_ids);
    },
  );

  it("sends a rule's user_data over the settings' one, hashed", async () => {
    const { body, lines } = await run({
      settings: {
        user_data: {
          email: { value: 'settings@example.com' },
          retailer_visitor_id: { value: 'v1' },
        },
      },
      map: { user_data: { map: { email: 'user.email' } } },
    });

    expect(body.id).toEqual({ mapping_key, email: digests });
    expect(body.retailer_visitor_id).toBe('v1');
    expect(JSON.stringify(body)).not.toContain('@example.com');
    expect(lines(Level.ERROR)).toEqual([]);
  });

  const missing = { errors: ['UserIdentifierMissing'], warnings: [] };
  it.each<[string, Run, boolean, string[]]>([
    ['no errors', {}, true, []],
    ['a missing identifier', { answer: missing }, false, []],
    [
      'a missing identifier next to a GUM ID',
      { answer: missing, settings: { user_data: { mapped_user_id: gum } } },
      true,
      [],
    ],
    [
      'another error next to a GUM ID',
      {
        answer: { errors: ['UserIdentifierMissing', 'Other'], warnings: [] },
        settings: { user_data: { mapped_user_id: gum } },
      },
      false,
      [],
    ],
    [
      'an empty body',
      { answer: '' },
      true,
      [
        expect.stringContaining(
          'Criteo answered 200 with an empty body: the payload may be malformed',
        ),
      ],
    ],
  ])('reads an answer with %s', async (_, input, ok, warnings) => {
    const { result, lines } = await run(input);

    expect(result.ok).toBe(ok);
    if (!ok)
      expect(result.failed?.criteo?.reason).toMatchObject({
        code: 'transport',
        message: 'Criteo Events API refused the event',
        retryable: false,
      });
    expect(lines(Level.WARN)).toEqual(warnings);
  });
});

describe('Criteo client IP and user agent behind a consent gate', () => {
  const settings: Settings = { partnerId: '12345', callerId: 'CALLER_ID' };
  const gate = (key: string): Mapping.Value => ({
    key,
    consent: { marketing: true },
  });
  const map = { ip: gate('user.ip'), user_agent: gate('user.userAgent') };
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
  ])('fills no default a mapping names (%s)', async (_, config, granted) => {
    const sent = async (marketing: boolean) => {
      const bodies: string[] = [];
      const { collector } = await startFlow({
        destinations: {
          criteo: {
            code: destinationCriteo,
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
      const { ip, user_agent: userAgent } = JSON.parse(bodies[0]);
      return JSON.parse(JSON.stringify({ ip, userAgent }));
    };

    expect(await sent(false)).toEqual({});
    expect(await sent(true)).toEqual(granted);
  });
});
