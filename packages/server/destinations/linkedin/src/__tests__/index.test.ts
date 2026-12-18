import type { WalkerOS, Collector } from '@walkeros/core';
import type { Config, Destination, Rules, Settings } from '../types';
import {
  clone,
  createEvent,
  createMockContext,
  createMockLogger,
  getEvent,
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

  test('per-event ruleId override', async () => {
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
                  ruleId: { value: '99999999' },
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
          config: { settings: { ...examples.minimal.settings, user_data } },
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
