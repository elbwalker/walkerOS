jest.mock('@aws-sdk/client-sns');
jest.mock('@aws-sdk/client-sts');

import {
  SNSClient,
  __getMockCalls,
  __resetMock,
  __setHarness,
} from '@aws-sdk/client-sns';
import {
  STSClient,
  __resetStsMock,
  __setStsHarness,
  __getStsMockCalls,
} from '@aws-sdk/client-sts';
import { createMockLogger } from '@walkeros/core';
import { setup, SETUP_KEYS, __resetAccountIdCache } from '../setup';
import { SetupSchema } from '../schemas/setup';
import {
  CreateTopicCommand,
  PublishCommand,
  GetTopicAttributesCommand,
  SubscribeCommand,
} from '@aws-sdk/client-sns';
import { GetCallerIdentityCommand } from '@aws-sdk/client-sts';

const env = {
  AWS: {
    SNSClient,
    STSClient,
    CreateTopicCommand,
    PublishCommand,
    GetTopicAttributesCommand,
    SubscribeCommand,
    GetCallerIdentityCommand,
  },
};

const savedEnv = { ...process.env };

afterAll(() => {
  process.env = savedEnv;
});

describe('SNS setup', () => {
  beforeEach(() => {
    __resetMock();
    __resetStsMock();
    __resetAccountIdCache();
    delete process.env.AWS_REGION;
    delete process.env.AWS_PROFILE;
    process.env.AWS_CONFIG_FILE = '/nonexistent/aws-config';
  });

  function ctorInput(method: 'SNSClient.ctor'): unknown {
    return __getMockCalls().find((c) => c.method === method)?.input;
  }

  function stsCtorInput(): unknown {
    return __getStsMockCalls().find((c) => c.method === 'STSClient.ctor')
      ?.input;
  }

  test('without env builds the SDK clients with config.credentials', async () => {
    __setStsHarness({ accountId: '111111111111' });
    const credentials = {
      accessKeyId: 'AKIDEXAMPLE',
      secretAccessKey: 'SECRET',
    };
    await setup({
      id: 'sns',
      config: {
        settings: { topicName: 'walkeros-events', region: 'us-west-2' },
        setup: true,
        credentials,
      },
      env: undefined,
      logger: createMockLogger(),
    });

    expect(ctorInput('SNSClient.ctor')).toMatchObject({
      region: 'us-west-2',
      credentials,
    });
    expect(stsCtorInput()).toMatchObject({ region: 'us-west-2', credentials });
  });

  test.each([
    [
      'setup.region first',
      {
        settings: { topicName: 'walkeros-events', region: 'us-west-2' },
        setup: { region: 'sa-east-1' },
      },
      'sa-east-1',
    ],
    [
      'then settings.region',
      {
        settings: { topicName: 'walkeros-events', region: 'us-west-2' },
        setup: true,
      },
      'us-west-2',
    ],
    [
      'then the topicArn region',
      {
        settings: {
          topicArn: 'arn:aws:sns:ap-south-1:111111111111:walkeros-events',
        },
        setup: true,
      },
      'ap-south-1',
    ],
  ])('region order: %s', async (_case, config, region) => {
    __setStsHarness({ accountId: '111111111111' });
    await setup({ id: 'sns', config, env, logger: createMockLogger() });
    expect(ctorInput('SNSClient.ctor')).toMatchObject({ region });
  });

  test('region order: then AWS_REGION, then eu-central-1', async () => {
    __setStsHarness({ accountId: '111111111111' });
    process.env.AWS_REGION = 'ca-central-1';
    const config = { settings: { topicName: 'walkeros-events' }, setup: true };
    await setup({ id: 'sns', config, env, logger: createMockLogger() });
    expect(ctorInput('SNSClient.ctor')).toMatchObject({
      region: 'ca-central-1',
    });

    __resetMock();
    __resetAccountIdCache();
    delete process.env.AWS_REGION;
    await setup({ id: 'sns', config, env, logger: createMockLogger() });
    expect(ctorInput('SNSClient.ctor')).toMatchObject({
      region: 'eu-central-1',
    });
  });

  test('closes its own client when a call fails', async () => {
    __setStsHarness({ accountId: '111111111111' });
    const destroy = jest.fn();
    class ClosingSNSClient extends SNSClient {
      destroy = destroy;
    }
    __setHarness({
      nextError: {
        name: 'AuthorizationErrorException',
        message: 'denied',
        $metadata: { httpStatusCode: 403 },
      },
    });

    await expect(
      setup({
        id: 'sns',
        config: { settings: { topicName: 'walkeros-events' }, setup: true },
        env: { AWS: { ...env.AWS, SNSClient: ClosingSNSClient } },
        logger: createMockLogger(),
      }),
    ).rejects.toThrow('denied');
    expect(destroy).toHaveBeenCalledTimes(1);
  });

  test('probes the topic in the caller partition', async () => {
    class ChinaSTSClient {
      async send(): Promise<unknown> {
        return {
          Account: '444444444444',
          Arn: 'arn:aws-cn:iam::444444444444:user/walkeros',
        };
      }
    }
    await setup({
      id: 'sns',
      config: {
        settings: { topicName: 'walkeros-events', region: 'cn-north-1' },
        setup: true,
      },
      env: { AWS: { ...env.AWS, STSClient: ChinaSTSClient } },
      logger: createMockLogger(),
    });
    const probe = __getMockCalls().find(
      (c) => c.method === 'GetTopicAttributes',
    );
    expect(probe?.input).toEqual({
      TopicArn: 'arn:aws-cn:sns:cn-north-1:444444444444:walkeros-events',
    });
  });

  test('a topicArn alone names the topic', async () => {
    __setStsHarness({ accountId: '111111111111' });
    await setup({
      id: 'sns',
      config: {
        settings: { topicArn: 'arn:aws:sns:eu-west-1:111111111111:from-arn' },
        setup: true,
      },
      env,
      logger: createMockLogger(),
    });
    const create = __getMockCalls().find((c) => c.method === 'CreateTopic');
    expect(create?.input).toEqual({ Name: 'from-arn' });
  });

  test('creates topic when GetTopicAttributes returns 404', async () => {
    __setStsHarness({ accountId: '111111111111' });
    const logger = createMockLogger();
    const result = await setup({
      id: 'sns',
      config: {
        settings: { topicName: 'walkeros-events' },
        setup: true,
      },
      env,
      logger,
    });

    expect(result).toEqual({
      topicArn: expect.stringContaining('walkeros-events'),
      topicCreated: true,
      attributesApplied: 0,
      tagsApplied: 0,
      subscriptionsCreated: 0,
    });

    const methods = __getMockCalls().map((c) => c.method);
    expect(methods).toContain('GetTopicAttributes');
    expect(methods).toContain('CreateTopic');
    const stsMethods = __getStsMockCalls().map((c) => c.method);
    expect(stsMethods).toContain('GetCallerIdentityCommand');
  });

  // CreateTopic writes nothing to a topic that exists. A new endpoint gets its
  // attributes with the Subscribe call, so it never receives unfiltered events.
  test.each([
    ['old', 2],
    ['new', 1],
  ])(
    'applies changed declared state to an existing topic (DisplayName %s)',
    async (displayName, attributesApplied) => {
      __setStsHarness({ accountId: '111111111111' });
      const arn = 'arn:aws:sns:eu-central-1:111111111111:walkeros-events';
      const endpoint = 'arn:aws:sqs:eu-central-1:111111111111:walkeros-q';
      __setHarness({
        topics: {
          [arn]: { topicArn: arn, attributes: { DisplayName: displayName } },
        },
      });

      const result = await setup({
        id: 'sns',
        config: {
          settings: { topicName: 'walkeros-events' },
          setup: {
            displayName: 'new',
            tags: { team: 'data' },
            subscriptions: [
              { protocol: 'sqs', endpoint, rawMessageDelivery: true },
            ],
          },
        },
        env,
        logger: createMockLogger(),
      });

      expect(result).toEqual({
        topicArn: arn,
        topicCreated: false,
        attributesApplied,
        tagsApplied: 1,
        subscriptionsCreated: 1,
      });
      const calls = __getMockCalls().filter((c) => !c.method.endsWith('.ctor'));
      expect(calls.map(({ method, input }) => [method, input])).toEqual([
        ['GetTopicAttributes', { TopicArn: arn }],
        ...(displayName === 'old'
          ? [
              [
                'SetTopicAttributes',
                {
                  TopicArn: arn,
                  AttributeName: 'DisplayName',
                  AttributeValue: 'new',
                },
              ],
            ]
          : []),
        [
          'TagResource',
          { ResourceArn: arn, Tags: [{ Key: 'team', Value: 'data' }] },
        ],
        [
          'Subscribe',
          {
            TopicArn: arn,
            Protocol: 'sqs',
            Endpoint: endpoint,
            Attributes: { RawMessageDelivery: 'true' },
          },
        ],
      ]);
    },
  );

  // Subscribe refuses attributes that differ from the subscription's own.
  test('sets changed attributes on an endpoint that is subscribed already', async () => {
    __setStsHarness({ accountId: '111111111111' });
    const arn = 'arn:aws:sns:eu-central-1:111111111111:walkeros-events';
    const endpoint = 'arn:aws:sqs:eu-central-1:111111111111:walkeros-q';
    __setHarness({
      topics: { [arn]: { topicArn: arn } },
      subscriptions: {
        [arn]: [
          {
            SubscriptionArn: `${arn}:sub-pre`,
            Protocol: 'sqs',
            Endpoint: endpoint,
          },
        ],
      },
    });

    await setup({
      id: 'sns',
      config: {
        settings: { topicName: 'walkeros-events' },
        setup: {
          subscriptions: [
            {
              protocol: 'sqs',
              endpoint,
              filterPolicy: { entity: ['order'] },
            },
          ],
        },
      },
      env,
      logger: createMockLogger(),
    });

    const input = { TopicArn: arn, Protocol: 'sqs', Endpoint: endpoint };
    const FilterPolicy = '{"entity":["order"]}';
    const calls = __getMockCalls().filter((c) => /Subscri/.test(c.method));
    expect(calls.map(({ method, input }) => [method, input])).toEqual([
      ['Subscribe', { ...input, Attributes: { FilterPolicy } }],
      ['Subscribe', { ...input, ReturnSubscriptionArn: true }],
      [
        'SetSubscriptionAttributes',
        {
          SubscriptionArn: `${arn}:sub-pre`,
          AttributeName: 'FilterPolicy',
          AttributeValue: FilterPolicy,
        },
      ],
    ]);
  });

  test('writes nothing to an existing topic when nothing is declared', async () => {
    __setStsHarness({ accountId: '111111111111' });
    const arn = 'arn:aws:sns:eu-central-1:111111111111:walkeros-events';
    __setHarness({
      topics: { [arn]: { topicArn: arn, attributes: {}, tags: {} } },
    });

    const result = await setup({
      id: 'sns',
      config: { settings: { topicName: 'walkeros-events' }, setup: true },
      env,
      logger: createMockLogger(),
    });

    expect(result).toEqual({
      topicArn: arn,
      topicCreated: false,
      attributesApplied: 0,
      tagsApplied: 0,
      subscriptionsCreated: 0,
    });
    expect(
      __getMockCalls()
        .map((c) => c.method)
        .filter((method) => !method.endsWith('.ctor')),
    ).toEqual(['GetTopicAttributes']);
  });

  test('applies displayName as a CreateTopic attribute', async () => {
    __setStsHarness({ accountId: '111111111111' });
    const logger = createMockLogger();
    await setup({
      id: 'sns',
      config: {
        settings: { topicName: 'walkeros-events' },
        setup: { displayName: 'My Events' },
      },
      env,
      logger,
    });

    const create = __getMockCalls().find((c) => c.method === 'CreateTopic');
    expect(create).toBeDefined();
    expect(create?.input).toEqual(
      expect.objectContaining({
        Name: 'walkeros-events',
        Attributes: expect.objectContaining({ DisplayName: 'My Events' }),
      }),
    );
  });

  test('applies kmsMasterKeyId as a CreateTopic attribute', async () => {
    __setStsHarness({ accountId: '111111111111' });
    const logger = createMockLogger();
    await setup({
      id: 'sns',
      config: {
        settings: { topicName: 'walkeros-events' },
        setup: { kmsMasterKeyId: 'alias/aws/sns' },
      },
      env,
      logger,
    });

    const create = __getMockCalls().find((c) => c.method === 'CreateTopic');
    expect(create?.input).toEqual(
      expect.objectContaining({
        Attributes: expect.objectContaining({
          KmsMasterKeyId: 'alias/aws/sns',
        }),
      }),
    );
  });

  test('applies tags via CreateTopic Tags parameter', async () => {
    __setStsHarness({ accountId: '111111111111' });
    const logger = createMockLogger();
    const result = await setup({
      id: 'sns',
      config: {
        settings: { topicName: 'walkeros-events' },
        setup: { tags: { env: 'prod', team: 'data' } },
      },
      env,
      logger,
    });

    const create = __getMockCalls().find((c) => c.method === 'CreateTopic');
    expect(create?.input).toEqual(
      expect.objectContaining({
        Tags: expect.arrayContaining([
          { Key: 'env', Value: 'prod' },
          { Key: 'team', Value: 'data' },
        ]),
      }),
    );
    expect(result?.tagsApplied).toBe(2);
  });

  test('FIFO topic auto-suffixes name and applies FifoTopic attributes', async () => {
    __setStsHarness({ accountId: '111111111111' });
    const logger = createMockLogger();
    await setup({
      id: 'sns',
      config: {
        settings: { topicName: 'orders' },
        setup: { fifoTopic: true },
      },
      env,
      logger,
    });

    const create = __getMockCalls().find((c) => c.method === 'CreateTopic');
    expect(create?.input).toEqual(
      expect.objectContaining({
        Name: 'orders.fifo',
        Attributes: expect.objectContaining({
          FifoTopic: 'true',
          ContentBasedDeduplication: 'true',
        }),
      }),
    );
    const infoCalls = (logger.info as jest.Mock).mock.calls.flat();
    expect(
      infoCalls.some((m) => typeof m === 'string' && /fifo/i.test(m)),
    ).toBe(true);
  });

  test('FIFO mismatch errors clearly', async () => {
    __setStsHarness({ accountId: '111111111111' });
    const logger = createMockLogger();
    await expect(
      setup({
        id: 'sns',
        config: {
          settings: { topicName: 'foo.fifo' },
          setup: { fifoTopic: false },
        },
        env,
        logger,
      }),
    ).rejects.toThrow(/FIFO suffix/i);
  });

  test('refuses an unknown setup option, naming it', async () => {
    const options = { displayName: 'Events', fifoTopik: true };
    await expect(
      setup({
        id: 'sns',
        config: { settings: { topicName: 'events' }, setup: options },
        env,
        logger: createMockLogger(),
      }),
    ).rejects.toThrow(/fifoTopik/);
    expect(__getMockCalls()).toEqual([]);
  });

  test('checks the keys of SetupSchema', () => {
    expect(SETUP_KEYS).toEqual(Object.keys(SetupSchema.shape));
  });

  test('creates declared subscriptions', async () => {
    __setStsHarness({ accountId: '111111111111' });
    const logger = createMockLogger();
    const result = await setup({
      id: 'sns',
      config: {
        settings: { topicName: 'walkeros-events' },
        setup: {
          subscriptions: [
            {
              protocol: 'sqs',
              endpoint:
                'arn:aws:sqs:eu-central-1:111111111111:walkeros-events-q',
            },
          ],
        },
      },
      env,
      logger,
    });

    expect(result?.subscriptionsCreated).toBe(1);
    const sub = __getMockCalls().find((c) => c.method === 'Subscribe');
    expect(sub?.input).toEqual(
      expect.objectContaining({
        Protocol: 'sqs',
        Endpoint: 'arn:aws:sqs:eu-central-1:111111111111:walkeros-events-q',
        TopicArn: expect.stringContaining('walkeros-events'),
      }),
    );
  });

  test('Subscribe is idempotent on re-run', async () => {
    __setStsHarness({ accountId: '111111111111' });
    const logger = createMockLogger();
    const settingsConfig = {
      settings: { topicName: 'walkeros-events' },
      setup: {
        subscriptions: [
          {
            protocol: 'sqs' as const,
            endpoint: 'arn:aws:sqs:eu-central-1:111111111111:walkeros-events-q',
          },
        ],
      },
    };
    await setup({ id: 'sns', config: settingsConfig, env, logger });
    __resetMock();
    __resetStsMock();
    __setStsHarness({ accountId: '111111111111' });
    __resetAccountIdCache();
    const result = await setup({
      id: 'sns',
      config: settingsConfig,
      env,
      logger,
    });
    expect(result?.subscriptionsCreated).toBe(1);
  });

  test('non-declared subscription is left untouched and not listed', async () => {
    __setStsHarness({ accountId: '111111111111' });
    const arn = 'arn:aws:sns:eu-central-1:111111111111:walkeros-events';
    __setHarness({
      topics: { [arn]: { topicArn: arn } },
      subscriptions: {
        [arn]: [
          {
            SubscriptionArn: `${arn}:sub-pre`,
            Protocol: 'email',
            Endpoint: 'ops@example.com',
          },
        ],
      },
    });
    const logger = createMockLogger();
    await setup({
      id: 'sns',
      config: {
        settings: { topicName: 'walkeros-events' },
        setup: { subscriptions: [] },
      },
      env,
      logger,
    });

    const methods = __getMockCalls().map((c) => c.method);
    expect(methods).not.toContain('ListSubscriptionsByTopic');
    expect(methods).not.toContain('Unsubscribe');
  });

  test('non-declared tag is left untouched, no tag listing', async () => {
    __setStsHarness({ accountId: '111111111111' });
    const arn = 'arn:aws:sns:eu-central-1:111111111111:walkeros-events';
    __setHarness({
      topics: { [arn]: { topicArn: arn, tags: { existing: 'preserve' } } },
    });
    const logger = createMockLogger();
    await setup({
      id: 'sns',
      config: {
        settings: { topicName: 'walkeros-events' },
        setup: { tags: { env: 'prod' } },
      },
      env,
      logger,
    });

    const methods = __getMockCalls().map((c) => c.method);
    expect(methods).not.toContain('ListTagsForResource');
    expect(methods).not.toContain('UntagResource');
  });

  test('setup: false short-circuits with no SDK calls', async () => {
    const logger = createMockLogger();
    const result = await setup({
      id: 'sns',
      config: {
        settings: { topicName: 'walkeros-events' },
        setup: false,
      },
      env,
      logger,
    });
    expect(result).toBeUndefined();
    expect(__getMockCalls()).toEqual([]);
    expect(__getStsMockCalls()).toEqual([]);
  });

  test('setup: true with no topicName throws', async () => {
    const logger = createMockLogger();
    await expect(
      setup({
        id: 'sns',
        config: { settings: { topicName: '' }, setup: true },
        env,
        logger,
      }),
    ).rejects.toThrow(/topicName/);
  });

  test('setup: true with defaults uses eu-central-1, no extras', async () => {
    __setStsHarness({ accountId: '111111111111' });
    const logger = createMockLogger();
    await setup({
      id: 'sns',
      config: {
        settings: { topicName: 'walkeros-events' },
        setup: true,
      },
      env,
      logger,
    });

    const create = __getMockCalls().find((c) => c.method === 'CreateTopic');
    expect(create?.input).toEqual({ Name: 'walkeros-events' });
  });

  test('returns structured result with every field', async () => {
    __setStsHarness({ accountId: '111111111111' });
    const logger = createMockLogger();
    const result = await setup({
      id: 'sns',
      config: {
        settings: { topicName: 'walkeros-events' },
        setup: {
          displayName: 'Events',
          tags: { env: 'prod' },
          subscriptions: [
            {
              protocol: 'sqs',
              endpoint:
                'arn:aws:sqs:eu-central-1:111111111111:walkeros-events-q',
              rawMessageDelivery: true,
            },
          ],
        },
      },
      env,
      logger,
    });

    expect(result).toEqual({
      topicArn: expect.any(String),
      topicCreated: true,
      attributesApplied: 2,
      tagsApplied: 1,
      subscriptionsCreated: 1,
    });
  });
});
