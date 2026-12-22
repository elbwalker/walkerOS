jest.mock('@google-cloud/pubsub');

import { PubSub } from '@google-cloud/pubsub';
import {
  __getMockCalls,
  __resetMockCalls,
  __setTopicHarness,
} from '@google-cloud/pubsub';
import type { Destination, Env, InitSettings, Settings } from '../types';
import {
  createEvent,
  createMockContext,
  createMockLogger,
} from '@walkeros/core';
import type { MockLogger } from '@walkeros/core';

interface ResolvedConfigShape {
  settings: Settings;
}

function isResolvedConfig(value: unknown): value is ResolvedConfigShape {
  if (typeof value !== 'object' || value === null) return false;
  const candidate: { settings?: unknown } = value;
  return typeof candidate.settings === 'object' && candidate.settings !== null;
}

async function callInit(
  destination: Destination,
  initSettings: InitSettings,
  envOverride?: Env,
  logger?: MockLogger,
): Promise<unknown> {
  if (!destination.init) throw new Error('destination.init undefined');
  const ctx = createMockContext({
    config: { settings: initSettings },
    env: envOverride ?? {},
    logger: logger ?? createMockLogger(),
    id: 'test-pubsub',
  });
  return destination.init(ctx);
}

describe('Server Destination Pub/Sub init', () => {
  let destination: Destination;

  beforeEach(() => {
    __resetMockCalls();
    destination = jest.requireActual('../').default;
    destination.config = {};
  });

  test('init throws when projectId is missing', async () => {
    const logger = createMockLogger();
    await expect(
      callInit(
        destination,
        { projectId: '', topic: 'events' },
        undefined,
        logger,
      ),
    ).rejects.toThrow('Config settings projectId missing');
  });

  test('init throws when topic is missing', async () => {
    const logger = createMockLogger();
    await expect(
      callInit(destination, { projectId: 'p', topic: '' }, undefined, logger),
    ).rejects.toThrow('Config settings topic missing');
  });

  test('init constructs the (mocked) PubSub client', async () => {
    const result = await callInit(destination, {
      projectId: 'p',
      topic: 'events',
    });
    expect(result).toBeTruthy();
    if (!result) return;
    const methods = __getMockCalls().map((c) => c.method);
    expect(methods).toContain('PubSub.ctor');
  });

  // The SDK drops TLS and credentials for every endpoint outside
  // googleapis.com unless it is told not to.
  test.each([
    ['localhost:8085', true],
    ['http://127.0.0.1:8085', true],
    ['pubsub.example.com:443', false],
    ['https://pubsub.example.com', false],
    ['europe-west3-pubsub.googleapis.com', false],
  ])(
    'sets emulator mode only for a local endpoint (%s)',
    async (apiEndpoint, emulatorMode) => {
      const settings = { projectId: 'p', topic: 'events', apiEndpoint };
      const options = { projectId: 'p', apiEndpoint, emulatorMode };

      await callInit(destination, settings);
      await destination.setup?.({
        id: 'test-pubsub',
        config: { settings, setup: true },
        env: {},
        logger: createMockLogger(),
      });

      const created = __getMockCalls().filter(
        (call) => call.method === 'PubSub.ctor',
      );
      expect(created.map((call) => call.args)).toEqual([[options], [options]]);
    },
  );

  test('init populates settings.client', async () => {
    const result = await callInit(destination, {
      projectId: 'p',
      topic: 'events',
    });
    expect(isResolvedConfig(result)).toBe(true);
    if (!isResolvedConfig(result)) return;
    expect(result.settings.client).toBeDefined();
  });

  test('init reuses a user-supplied client without invoking the constructor', async () => {
    const userClient = new PubSub();
    __resetMockCalls();

    const result = await callInit(destination, {
      projectId: 'p',
      topic: 'events',
      client: userClient,
    });
    expect(isResolvedConfig(result)).toBe(true);
    if (!isResolvedConfig(result)) return;
    expect(result.settings.client).toBe(userClient);
    const methods = __getMockCalls().map((c) => c.method);
    expect(methods).not.toContain('PubSub.ctor');
  });

  test('init parses string credentials JSON', async () => {
    const credsObj = {
      client_email: 'sa@example.com',
      private_key: '-----BEGIN PRIVATE KEY-----',
    };
    const result = await callInit(destination, {
      projectId: 'p',
      topic: 'events',
      credentials: JSON.stringify(credsObj),
    });
    expect(isResolvedConfig(result)).toBe(true);
    if (!isResolvedConfig(result)) return;
    expect(result.settings.credentials).toEqual(credsObj);
  });

  test('init throws on invalid credentials JSON', async () => {
    const logger = createMockLogger();
    await expect(
      callInit(
        destination,
        {
          projectId: 'p',
          topic: 'events',
          credentials: 'not-json',
        },
        undefined,
        logger,
      ),
    ).rejects.toThrow('Invalid credentials JSON');
  });

  test('destroy calls client.close()', async () => {
    const result = await callInit(destination, {
      projectId: 'p',
      topic: 'events',
    });
    expect(isResolvedConfig(result)).toBe(true);
    if (!isResolvedConfig(result)) return;

    if (!destination.destroy) throw new Error('destroy missing');
    await destination.destroy({
      id: 'test-pubsub',
      config: result,
      env: {},
      logger: createMockLogger(),
    });

    const methods = __getMockCalls().map((c) => c.method);
    expect(methods).toContain('PubSub.close');
  });

  test('destroy is a no-op when settings is missing', async () => {
    if (!destination.destroy) throw new Error('destroy missing');
    await expect(
      destination.destroy({
        id: 'test-pubsub',
        config: {},
        env: {},
        logger: createMockLogger(),
      }),
    ).resolves.toBeUndefined();
  });

  test.each([
    ['INVALID_ARGUMENT, an oversize message', 3, { retryable: false }],
    ['UNAVAILABLE', 14, { retryable: true }],
    ['a REST 400', 400, { status: 400, retryable: false }],
  ])(
    'a publish failing with %s is retryable as the SDK retries it',
    async (_name, code, expected) => {
      const config = await callInit(destination, {
        projectId: 'p',
        topic: 'events',
      });
      if (!isResolvedConfig(config) || !destination.push)
        throw new Error('init returned no config');
      __setTopicHarness({
        publishError: Object.assign(new Error('rejected'), { code }),
      });
      await expect(
        destination.push(
          createEvent(),
          createMockContext({ config, id: 'test-pubsub' }),
        ),
      ).rejects.toMatchObject({ code: 'transport', ...expected });
    },
  );

  test.each([
    [10000, { attempt: 2500, wait: 1000, total: 9500 }],
    [4000, { attempt: 1000, wait: 400, total: 3800 }],
  ])(
    'a publish at config.timeout %i retries only inside it',
    async (timeout, { attempt, wait, total }) => {
      const config = await callInit(destination, {
        projectId: 'p',
        topic: 'events',
      });
      if (!isResolvedConfig(config) || !destination.push)
        throw new Error('init returned no config');
      await destination.push(
        createEvent(),
        createMockContext({
          config: { ...config, timeout },
          id: 'test-pubsub',
        }),
      );

      const topicCall = __getMockCalls().find((c) => c.method === 'topic');
      expect(topicCall?.args[1]).toEqual({
        messageOrdering: false,
        gaxOpts: {
          timeout: attempt,
          retry: {
            backoffSettings: {
              initialRetryDelayMillis: wait,
              retryDelayMultiplier: 1,
              maxRetryDelayMillis: wait,
              initialRpcTimeoutMillis: attempt,
              rpcTimeoutMultiplier: 1,
              maxRpcTimeoutMillis: attempt,
              totalTimeoutMillis: total,
            },
          },
        },
      });
      expect(total).toBeLessThanOrEqual(timeout);
    },
  );
});
