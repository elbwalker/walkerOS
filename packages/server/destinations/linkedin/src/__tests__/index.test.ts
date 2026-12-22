import type {
  Collector,
  Mapping as WalkerOSMapping,
  StandardEventName,
  WalkerOS,
} from '@walkeros/core';
import type { Config, Destination, Mapping, Rules, Settings } from '../types';
import {
  clone,
  createEvent,
  createMockContext,
  createMockLogger,
  getEvent,
  Level,
  Logger,
  StepError,
} from '@walkeros/core';
import { startFlow } from '@walkeros/collector';
import { destinationLinkedIn } from '..';
import { examples, schemas } from '../dev';

const { env } = examples;

describe('Server Destination LinkedIn', () => {
  let destination: Destination;
  let elb: WalkerOS.Elb;
  const accessToken = 's3cr3t';
  const conversionRuleId = '12345678';
  const mockSendServer = jest.fn();

  const testEnv = clone(env.push);
  testEnv.sendServer = mockSendServer;

  beforeEach(async () => {
    jest.clearAllMocks();

    mockSendServer.mockResolvedValue({
      data: {},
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
      id: 'test-linkedin',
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
        id: 'test-linkedin',
      }),
    ).rejects.toThrow('Config settings accessToken, conversionRuleId missing');
  });

  test('init - missing conversionRuleId throws', async () => {
    const mockCollector = {} as Collector.Instance;
    await expect(
      destination.init({
        config: { settings: { accessToken, conversionRuleId: '' } },
        collector: mockCollector,
        env: testEnv,
        logger: createMockLogger(),
        id: 'test-linkedin',
      }),
    ).rejects.toThrow('Config settings conversionRuleId missing');
  });

  test('init - valid config returns correctly', async () => {
    const config = await getConfig({ accessToken, conversionRuleId });
    expect(config).toEqual(
      expect.objectContaining({
        settings: { accessToken, conversionRuleId, apiVersion: '202604' },
      }),
    );
  });

  test('init - default apiVersion is 202604', async () => {
    const config = await getConfig({ accessToken, conversionRuleId });
    expect(config.settings.apiVersion).toBe('202604');
  });

  test('init - custom apiVersion is preserved', async () => {
    const config = await getConfig({
      accessToken,
      conversionRuleId,
      apiVersion: '202501',
    });
    expect(config.settings.apiVersion).toBe('202501');
  });

  test('environment customization', async () => {
    const customSendServer = jest.fn();
    customSendServer.mockResolvedValue({ data: {} });

    const customEnv = { sendServer: customSendServer };
    const event = createEvent({
      name: 'form submit',
      user: { email: 'test@test.com' },
    });
    const config: Config = {
      settings: { accessToken, conversionRuleId, apiVersion: '202604' },
    };

    await destination.push(
      event,
      createMockContext({
        config,
        rule: {},
        env: customEnv,
        id: 'test-linkedin',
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
    const config: Config = {
      settings: { accessToken, conversionRuleId, apiVersion: '202604' },
    };

    await expect(
      destination.push(
        event,
        createMockContext({
          config,
          rule: {},
          env: testEnv,
          id: 'test-linkedin',
        }),
      ),
    ).rejects.toThrow();
  });

  test('headers - all 5 required headers are sent', async () => {
    const event = createEvent({
      name: 'form submit',
      user: { email: 'test@test.com' },
    });
    const config: Config = {
      settings: {
        accessToken,
        conversionRuleId,
        apiVersion: '202604',
      },
    };

    await destination.push(
      event,
      createMockContext({
        config,
        rule: {},
        env: testEnv,
        id: 'test-linkedin',
      }),
    );

    expect(mockSendServer).toHaveBeenCalled();
    const options = mockSendServer.mock.calls[0][2];
    expect(options.headers).toEqual({
      Authorization: `Bearer ${accessToken}`,
      'Content-Type': 'application/json',
      'X-Restli-Protocol-Version': '2.0.0',
      'X-RestLi-Method': 'BATCH_CREATE',
      'Linkedin-Version': '202604',
    });
  });

  test('headers - custom apiVersion in Linkedin-Version header', async () => {
    const event = createEvent({
      name: 'form submit',
      user: { email: 'test@test.com' },
    });
    const config: Config = {
      settings: {
        accessToken,
        conversionRuleId,
        apiVersion: '202501',
      },
    };

    await destination.push(
      event,
      createMockContext({
        config,
        rule: {},
        env: testEnv,
        id: 'test-linkedin',
      }),
    );

    const options = mockSendServer.mock.calls[0][2];
    expect(options.headers['Linkedin-Version']).toBe('202501');
  });

  test('no userIds fails - event without email or li_fat_id is not sent', async () => {
    const event = createEvent({
      name: 'form submit',
      user: { id: 'user-123' },
    });
    const config: Config = {
      settings: { accessToken, conversionRuleId, apiVersion: '202604' },
    };

    await expect(
      destination.push(
        event,
        createMockContext({
          config,
          rule: {},
          env: testEnv,
          id: 'test-linkedin',
        }),
      ),
    ).rejects.toMatchObject({ code: 'missing-input' });

    expect(mockSendServer).not.toHaveBeenCalled();
  });

  test('conversion value - amount is string in payload', async () => {
    const event = getEvent('order complete', {
      timestamp: 1700000000000,
      data: { value: 99.99, currency: 'EUR' },
      user: { email: 'test@test.com' },
    });
    const config: Config = {
      settings: { accessToken, conversionRuleId, apiVersion: '202604' },
      mapping: {
        order: {
          complete: {
            settings: {
              conversion: {
                map: {
                  value: 'data.value',
                  currency: { key: 'data.currency', value: 'EUR' },
                },
              },
            },
          },
        },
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
    const cv = requestBody.elements[0].conversionValue;
    expect(cv.amount).toBe('99.99');
    expect(typeof cv.amount).toBe('string');
    expect(cv.currencyCode).toBe('EUR');
  });

  test('per-event conversion id override', async () => {
    const event = getEvent('order complete', {
      timestamp: 1700000000000,
      user: { email: 'test@test.com' },
    });
    const config: Config = {
      settings: { accessToken, conversionRuleId, apiVersion: '202604' },
      mapping: {
        order: {
          complete: {
            settings: {
              conversion: {
                map: {
                  id: { value: '99999999' },
                },
              },
            },
          },
        },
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
    expect(requestBody.elements[0].conversion).toBe(
      'urn:lla:llaPartnerConversion:99999999',
    );
  });

  test('conversionHappenedAt uses event.timestamp in milliseconds', async () => {
    const event = createEvent({
      name: 'form submit',
      timestamp: 1700000900000,
      user: { email: 'test@test.com' },
    });
    const config: Config = {
      settings: { accessToken, conversionRuleId, apiVersion: '202604' },
    };

    await destination.push(
      event,
      createMockContext({
        config,
        rule: {},
        env: testEnv,
        id: 'test-linkedin',
      }),
    );

    const requestBody = JSON.parse(mockSendServer.mock.calls[0][1]);
    expect(requestBody.elements[0].conversionHappenedAt).toBe(1700000900000);
  });

  test('eventId from event.id for deduplication', async () => {
    const event = createEvent({
      name: 'form submit',
      timestamp: 1700000900000,
      user: { email: 'test@test.com' },
    });
    const config: Config = {
      settings: { accessToken, conversionRuleId, apiVersion: '202604' },
    };

    await destination.push(
      event,
      createMockContext({
        config,
        rule: {},
        env: testEnv,
        id: 'test-linkedin',
      }),
    );

    const requestBody = JSON.parse(mockSendServer.mock.calls[0][1]);
    expect(requestBody.elements[0].eventId).toBe(event.id);
  });

  test('endpoint uses default URL', async () => {
    const event = createEvent({
      name: 'form submit',
      user: { email: 'test@test.com' },
    });
    const config: Config = {
      settings: { accessToken, conversionRuleId, apiVersion: '202604' },
    };

    await destination.push(
      event,
      createMockContext({
        config,
        rule: {},
        env: testEnv,
        id: 'test-linkedin',
      }),
    );

    const calledUrl = mockSendServer.mock.calls[0][0];
    expect(calledUrl).toBe('https://api.linkedin.com/rest/conversionEvents');
  });

  test('endpoint uses custom URL', async () => {
    const event = createEvent({
      name: 'form submit',
      user: { email: 'test@test.com' },
    });
    const config: Config = {
      settings: {
        accessToken,
        conversionRuleId,
        apiVersion: '202604',
        url: 'https://custom.api.com/rest/',
      },
    };

    await destination.push(
      event,
      createMockContext({
        config,
        rule: {},
        env: testEnv,
        id: 'test-linkedin',
      }),
    );

    const calledUrl = mockSendServer.mock.calls[0][0];
    expect(calledUrl).toBe('https://custom.api.com/rest/conversionEvents');
  });
});

describe('LinkedIn user data key table', () => {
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
        linkedin: {
          code: destinationLinkedIn,
          config: {
            settings: { ...examples.minimal.settings, user_data },
            mapping: { form: { submit: {} } },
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
          'LinkedIn user data keys dropped, not in its key table: em',
        ),
        {
          step: 'destination.linkedin',
          code: 'not-sent',
          event: 'form submit',
        },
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

describe('LinkedIn conversions of a rule', () => {
  const settings: Settings = {
    accessToken: 's3cr3t',
    conversionRuleId: '12345678',
  };
  const user = { email: 'user@example.com' };

  /** One event through a real collector: what was sent, the result, the lines. */
  async function run(config: Config, event: WalkerOS.DeepPartialEvent) {
    const sent: unknown[] = [];
    const logs: { level: Level; message: string; context: unknown }[] = [];
    const { collector } = await startFlow({
      logger: {
        level: 'DEBUG',
        handler: (level, message, context) =>
          void logs.push({ level, message, context }),
      },
      destinations: {
        linkedin: {
          code: destinationLinkedIn,
          config,
          env: {
            sendServer: async (_url: string, body: string) => {
              sent.push(JSON.parse(body).elements[0]);
              return { data: {} };
            },
          },
        },
      },
    });
    const result = await collector.push(event);
    const lines = (level: Level) => logs.filter((line) => line.level === level);
    return { sent, result, lines };
  }

  const order = (settings?: Mapping, data?: WalkerOSMapping.Data): Rules => ({
    order: { complete: { settings, data } },
  });
  const conversion = (map: WalkerOSMapping.Map): Mapping => ({
    conversion: { map },
  });

  it.each<[string, StandardEventName, Rules, unknown[]]>([
    ['an event without a rule', 'page view', order(), []],
    [
      'a rule without a conversion',
      'order complete',
      order(),
      ['urn:lla:llaPartnerConversion:12345678'],
    ],
    [
      'a rule with its own conversion',
      'order complete',
      order(conversion({ id: { value: '999' } })),
      ['urn:lla:llaPartnerConversion:999'],
    ],
  ])(
    'sends only events a rule matches (%s)',
    async (_, name, mapping, conversions) => {
      const { sent, result, lines } = await run(
        { settings, mapping },
        getEvent(name, { user }),
      );

      expect(result.ok).toBe(true);
      expect(sent).toEqual(
        conversions.map((conversion) =>
          expect.objectContaining({ conversion }),
        ),
      );
      expect(
        lines(Level.DEBUG).filter(
          ({ message }) => message === 'Event without a mapping rule not sent',
        ),
      ).toHaveLength(conversions.length ? 0 : 1);
    },
  );

  const names = {
    firstName: { value: 'Mike' },
    lastName: { value: 'Smith' },
  };
  const email = {
    idType: 'SHA256_EMAIL',
    idValue: 'b4c9a289323b21a01c3e940f150eb9b8c542587f1abfd8f0e1cc1ffc5e475514',
  };

  it.each<
    [string, WalkerOS.User, Settings['user_data'], Mapping, object | undefined]
  >([
    [
      'both names alone',
      {},
      names,
      {},
      {
        user: {
          userIds: [],
          userInfo: { firstName: 'Mike', lastName: 'Smith' },
        },
      },
    ],
    [
      'an IP address alone',
      {},
      { ip: { value: '103.20.92.12' } },
      {},
      {
        user: {
          userIds: [
            { idType: 'PLAINTEXT_IP_ADDRESS', idValue: '103.20.92.12' },
          ],
        },
      },
    ],
    ['one name alone', {}, { firstName: names.firstName }, {}, undefined],
    [
      'a value with its currency',
      user,
      undefined,
      conversion({ value: { value: 50 }, currency: { value: 'EUR' } }),
      {
        user: { userIds: [email] },
        conversionValue: { currencyCode: 'EUR', amount: '50' },
      },
    ],
    [
      'a value without a currency',
      user,
      undefined,
      conversion({ value: { value: 50 }, currency: 'data.missing' }),
      { user: { userIds: [email] }, conversionValue: { amount: '50' } },
    ],
  ])(
    "sends LinkedIn's documented forms (%s)",
    async (name, user, user_data, rule, element) => {
      const { sent, result, lines } = await run(
        { settings: { ...settings, user_data }, mapping: order(rule) },
        getEvent('order complete', { user }),
      );

      if (element) {
        expect(result.ok).toBe(true);
        expect(sent).toEqual([
          {
            conversion: 'urn:lla:llaPartnerConversion:12345678',
            conversionHappenedAt: expect.any(Number),
            eventId: expect.any(String),
            ...element,
          },
        ]);
      } else {
        expect(sent).toEqual([]);
        expect(result.failed?.linkedin?.reason?.code).toBe('missing-input');
      }
      const warnings = lines(Level.WARN).map(({ message }) => message);
      expect(warnings).toEqual(
        name === 'a value without a currency'
          ? [expect.stringContaining('currencyCode')]
          : [],
      );
    },
  );

  it.each([
    ['a string', '987'],
    ['a number, as the web package takes it', 987],
  ])('the conversion override reads id (%s)', async (_, value) => {
    const { sent } = await run(
      { settings, mapping: order(conversion({ id: { value } })) },
      getEvent('order complete', { user }),
    );

    expect(sent).toEqual([
      expect.objectContaining({
        conversion: 'urn:lla:llaPartnerConversion:987',
      }),
    ]);
  });

  it.each<[string, WalkerOSMapping.Map, string]>([
    [
      'an id that resolves to nothing',
      { id: 'data.missing' },
      'LinkedIn conversion id is no rule ID: sent as conversionRuleId',
    ],
    [
      'an id and a currency that resolve to nothing',
      { id: 'data.missing', value: 'data.value', currency: 'data.missing' },
      'LinkedIn conversion id is no rule ID: sent as conversionRuleId. LinkedIn conversion value sent without currencyCode',
    ],
  ])('names %s in one WARN line', async (_, map, line) => {
    const { sent, result, lines } = await run(
      { settings, mapping: order(conversion(map)) },
      getEvent('order complete', { user }),
    );

    expect(result.ok).toBe(true);
    expect(sent).toEqual([
      expect.objectContaining({
        conversion: 'urn:lla:llaPartnerConversion:12345678',
      }),
    ]);
    expect(lines(Level.WARN).map(({ message }) => message)).toEqual([
      expect.stringContaining(line),
    ]);
  });

  it('refuses a conversion that is no mapping value', () => {
    expect(
      schemas.MappingSchema.safeParse({
        conversion: { ruleId: { value: '987' } },
      }).success,
    ).toBe(false);
  });

  it('names a conversion key and a user key it does not send in one ERROR line', async () => {
    // A flow file is not type-checked: its user_data can hold any key.
    const user_data: Record<string, string> = { em: 'user.email' };
    const { sent, lines } = await run(
      {
        settings: { ...settings, user_data },
        mapping: order(
          conversion({
            eventId: 'id',
            value: 'data.value',
            currency: 'data.currency',
          }),
        ),
      },
      getEvent('order complete', { user }),
    );

    expect(sent).toHaveLength(1);
    const errors = lines(Level.ERROR);
    expect(errors).toHaveLength(1);
    expect(errors[0].message).toContain(
      'LinkedIn user data keys dropped, not in its key table: em. LinkedIn conversion keys eventId left out',
    );
    expect(errors[0].context).toMatchObject({ code: 'not-sent' });
  });

  it.each<[string, Settings['user_data'], object | undefined, string[]]>([
    ['one name', { firstName: { value: 'Ada' } }, undefined, ['firstName']],
    [
      'the other fields without names',
      {
        title: { value: 'CTO' },
        companyName: { value: 'Acme' },
        countryCode: { value: 'DE' },
      },
      undefined,
      ['title', 'companyName', 'countryCode'],
    ],
    [
      'a field that is not text beside both names',
      {
        firstName: { value: 'Ada' },
        lastName: { value: 'Lovelace' },
        title: { value: 7 },
      },
      { firstName: 'Ada', lastName: 'Lovelace' },
      ['title'],
    ],
    [
      'no empty field',
      {
        firstName: { value: 'Ada' },
        lastName: { value: 'Lovelace' },
        title: { value: '' },
      },
      { firstName: 'Ada', lastName: 'Lovelace' },
      [],
    ],
  ])('names %s it does not send', async (_, user_data, userInfo, named) => {
    const { sent, lines } = await run(
      { settings: { ...settings, user_data }, mapping: order() },
      getEvent('order complete', { user }),
    );

    expect(sent).toEqual([
      expect.objectContaining({
        user: { userIds: [expect.anything()], userInfo },
      }),
    ]);
    expect(lines(Level.ERROR).map(({ message }) => message)).toEqual(
      named.length
        ? [
            `LinkedIn userInfo ${named.join(', ')} left out: LinkedIn takes it as text, together with firstName and lastName`,
          ]
        : [],
    );
  });
});
