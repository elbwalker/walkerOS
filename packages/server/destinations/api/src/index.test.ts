import type { Destination as CoreDestination, WalkerOS } from '@walkeros/core';
import type { DestinationAPI } from '.';
import {
  createEvent,
  getEvent,
  clone,
  createMockContext,
  createMockLogger,
} from '@walkeros/core';
import { startFlow } from '@walkeros/collector';
import { examples } from './dev';

describe('Destination API', () => {
  const mockSendServer = jest.fn();

  let destination: DestinationAPI.Destination;
  let event: WalkerOS.Event;
  const url = 'https://api.example.com/';

  // Create test environment using clone and modify sendServer function
  const testEnv = clone(examples.env.push);
  testEnv.sendServer = mockSendServer;

  const mockLogger = createMockLogger();

  beforeEach(async () => {
    jest.clearAllMocks();

    destination = jest.requireActual('.').default;
    event = createEvent();
  });

  test('init', async () => {
    // Test with no URL - fails with config and does not call sendServer
    await expect(
      destination.push(
        event,
        createMockContext({
          config: {},
          env: testEnv,
          logger: mockLogger,
          id: 'test-api',
        }),
      ),
    ).rejects.toMatchObject({ code: 'config' });
    expect(mockSendServer).not.toHaveBeenCalled();

    // Test with URL - should call sendServer
    await destination.push(
      event,
      createMockContext({
        config: { settings: { url } },
        env: testEnv,
        logger: mockLogger,
        id: 'test-api',
      }),
    );
    expect(mockSendServer).toHaveBeenCalledTimes(1);

    const [calledUrl, calledData, calledOptions] = mockSendServer.mock.calls[0];
    expect(calledUrl).toBe(url);
    expect(JSON.parse(calledData)).toEqual(event);
    expect(calledOptions).toEqual(
      expect.objectContaining({
        method: undefined,
        headers: undefined,
        timeout: undefined,
      }),
    );
  });

  test('environment customization', async () => {
    const customSendServer = jest.fn();
    const customEnv = { sendServer: customSendServer };

    await destination.push(
      event,
      createMockContext({
        config: { settings: { url } },
        env: customEnv,
        logger: mockLogger,
        id: 'test-api',
      }),
    );

    expect(customSendServer).toHaveBeenCalledTimes(1);
    expect(customSendServer).toHaveBeenCalledWith(
      url,
      JSON.stringify(event),
      expect.objectContaining({}),
    );

    // Verify mockSendServer was not called
    expect(mockSendServer).not.toHaveBeenCalled();
  });

  test('transform', async () => {
    await destination.push(
      event,
      createMockContext({
        config: { settings: { url, transform: () => 'transformed' } },
        env: testEnv,
        logger: mockLogger,
        id: 'test-api',
      }),
    );
    expect(mockSendServer).toHaveBeenCalledWith(
      url,
      'transformed',
      expect.objectContaining({}),
    );
  });

  test('headers', async () => {
    await destination.push(
      event,
      createMockContext({
        config: { settings: { url, headers: { foo: 'bar' } } },
        env: testEnv,
        logger: mockLogger,
        id: 'test-api',
      }),
    );
    expect(mockSendServer).toHaveBeenCalledWith(
      url,
      expect.any(String),
      expect.objectContaining({
        headers: { foo: 'bar' },
      }),
    );
  });

  test('method', async () => {
    await destination.push(
      event,
      createMockContext({
        config: { settings: { url, method: 'POST' } },
        env: testEnv,
        logger: mockLogger,
        id: 'test-api',
      }),
    );
    expect(mockSendServer).toHaveBeenCalledWith(
      url,
      expect.any(String),
      expect.objectContaining({
        method: 'POST',
      }),
    );
  });

  test('timeout', async () => {
    await destination.push(
      event,
      createMockContext({
        config: { settings: { url, timeout: 10000 } },
        env: testEnv,
        logger: mockLogger,
        id: 'test-api',
      }),
    );
    expect(mockSendServer).toHaveBeenCalledWith(
      url,
      expect.any(String),
      expect.objectContaining({
        timeout: 10000,
      }),
    );
  });

  test('event entity action', async () => {
    await destination.push(
      event,
      createMockContext({
        config: {
          settings: { url },
          mapping: { entity: { action: { data: 'data' } } },
        },
        env: testEnv,
        logger: mockLogger,
        id: 'test-api',
      }),
    );

    expect(mockSendServer).toHaveBeenCalledWith(
      url,
      JSON.stringify(event),
      expect.any(Object),
    );
  });

  test.each(['GET', 'head'])(
    'refuses method %s, which carries no body',
    async (method) => {
      const sendServer = jest.fn().mockResolvedValue({});
      const error = {
        code: 'config',
        message: `API destination cannot send the event with method ${method.toUpperCase()}: use POST, PUT, PATCH or DELETE`,
      };
      const { collector } = await startFlow({
        destinations: {
          api: {
            code: destination,
            config: { settings: { url, method } },
            env: { sendServer },
          },
        },
      });

      const result = await collector.push(getEvent('product view'));
      const context = createMockContext({
        config: { settings: { url, method } },
        env: { sendServer },
        logger: mockLogger,
        id: 'test-api',
      });

      expect(result.failed?.api?.reason).toMatchObject(error);
      await expect(destination.push(event, context)).rejects.toMatchObject(
        error,
      );
      await expect(
        destination.pushBatch!(
          { key: '* *', entries: [{ event }], events: [event], data: [] },
          context,
        ),
      ).rejects.toMatchObject(error);
      expect(sendServer).not.toHaveBeenCalled();
      await collector.command('shutdown');
    },
  );

  test('logging', async () => {
    const testLogger = createMockLogger();

    await destination.push(
      event,
      createMockContext({
        config: { settings: { url, method: 'PUT' } },
        env: testEnv,
        logger: testLogger,
        id: 'test-api',
      }),
    );

    expect(testLogger.debug).toHaveBeenCalledWith(
      'API destination sending request',
      expect.objectContaining({
        url,
        method: 'PUT',
        eventName: event.name,
      }),
    );
  });

  describe('pushBatch', () => {
    const batchOf = (
      entries: Array<CoreDestination.BatchEntry<DestinationAPI.Mapping>>,
    ): CoreDestination.Batch<DestinationAPI.Mapping> => ({
      key: '* *',
      entries,
      events: entries.map((entry) => entry.event),
      data: entries.flatMap((entry) => (entry.data ? [entry.data] : [])),
    });

    test('is exposed so the collector engages config.batch', () => {
      expect(typeof destination.pushBatch).toBe('function');
    });

    test('sends one request per batch carrying every event', async () => {
      const events = [getEvent('product view'), getEvent('order complete')];

      await destination.pushBatch!(
        batchOf(events.map((e) => ({ event: e }))),
        createMockContext({
          config: { settings: { url } },
          env: testEnv,
          logger: mockLogger,
          id: 'test-api',
        }),
      );

      expect(mockSendServer).toHaveBeenCalledTimes(1);
      const [calledUrl, calledData] = mockSendServer.mock.calls[0];
      expect(calledUrl).toBe(url);
      expect(JSON.parse(calledData)).toEqual(events);
    });

    test('sends entry data when present, raw event otherwise', async () => {
      const first = getEvent('product view');
      const second = getEvent('order complete');
      const mapped = { custom: 'data' };

      await destination.pushBatch!(
        batchOf([
          { event: first, rule: { data: 'data' }, data: mapped },
          { event: second },
        ]),
        createMockContext({
          config: { settings: { url } },
          env: testEnv,
          logger: mockLogger,
          id: 'test-api',
        }),
      );

      expect(mockSendServer).toHaveBeenCalledTimes(1);
      const [, calledData] = mockSendServer.mock.calls[0];
      expect(JSON.parse(calledData)).toEqual([mapped, second]);
    });

    test('leaves out an entry whose data mapping resolved to nothing', async () => {
      const sendServer = jest.fn().mockResolvedValue({});
      const { collector } = await startFlow({
        destinations: {
          api: {
            code: destination,
            config: {
              settings: { url },
              batch: { size: 10, wait: 60_000 },
              mapping: {
                product: {
                  view: {
                    data: {
                      map: {
                        email: {
                          key: 'user.email',
                          consent: { marketing: true },
                        },
                      },
                    },
                  },
                },
              },
            },
            env: { sendServer },
          },
        },
      });

      await collector.push(
        getEvent('product view', {
          consent: { marketing: true },
          user: { email: 'a@example.com' },
        }),
      );
      await collector.push(
        getEvent('product view', {
          consent: { functional: true },
          user: { email: 'b@example.com' },
        }),
      );
      await collector.command('flush');

      expect(sendServer).toHaveBeenCalledTimes(1);
      expect(sendServer.mock.calls[0][1]).toBe(
        JSON.stringify([{ email: 'a@example.com' }]),
      );
      await collector.command('shutdown');
    });

    test.each([
      ['push', undefined],
      ['batch', { size: 10, wait: 60_000 }],
    ])(
      'leaves a removed field out of the event it sends (%s)',
      async (_, batch) => {
        const sendServer = jest.fn().mockResolvedValue({});
        const { collector } = await startFlow({
          destinations: {
            api: {
              code: destination,
              config: {
                settings: { url },
                batch,
                mapping: { product: { view: { remove: ['user.email'] } } },
              },
              env: { sendServer },
            },
          },
        });

        await collector.push(
          getEvent('product view', { user: { email: 'person@example.com' } }),
        );
        await collector.command('flush');

        expect(sendServer).toHaveBeenCalledTimes(1);
        const body: string = sendServer.mock.calls[0][1];
        expect(body).toContain('product view');
        expect(body).not.toContain('person@example.com');
        await collector.command('shutdown');
      },
    );

    test('applies transform to each batch item', async () => {
      const events = [getEvent('product view'), getEvent('order complete')];
      const transformFn = jest.fn(
        (data?: unknown) => `wrapped:${JSON.stringify(data)}`,
      );
      const transform: DestinationAPI.Transform = transformFn;

      await destination.pushBatch!(
        batchOf(events.map((e) => ({ event: e }))),
        createMockContext({
          config: { settings: { url, transform } },
          env: testEnv,
          logger: mockLogger,
          id: 'test-api',
        }),
      );

      expect(transformFn).toHaveBeenCalledTimes(2);
      expect(mockSendServer).toHaveBeenCalledTimes(1);
      const [, calledData] = mockSendServer.mock.calls[0];
      expect(JSON.parse(calledData)).toEqual(
        events.map((e) => `wrapped:${JSON.stringify(e)}`),
      );
    });

    test("joins a transform's JSON body as its value", async () => {
      const events = [getEvent('product view'), getEvent('order complete')];
      const transform: DestinationAPI.Transform = (data) =>
        JSON.stringify({ wrapped: data });

      await destination.pushBatch!(
        batchOf(events.map((e) => ({ event: e }))),
        createMockContext({
          config: { settings: { url, transform } },
          env: testEnv,
          logger: mockLogger,
          id: 'test-api',
        }),
      );

      const [, calledData] = mockSendServer.mock.calls[0];
      expect(JSON.parse(calledData)).toEqual(
        events.map((e) => ({ wrapped: e })),
      );
    });

    test('fails without a url', async () => {
      await expect(
        destination.pushBatch!(
          batchOf([{ event: getEvent('product view') }]),
          createMockContext({
            config: {},
            env: testEnv,
            logger: mockLogger,
            id: 'test-api',
          }),
        ),
      ).rejects.toMatchObject({ code: 'config' });

      expect(mockSendServer).not.toHaveBeenCalled();
    });

    test('forwards headers, method and timeout', async () => {
      await destination.pushBatch!(
        batchOf([{ event: getEvent('product view') }]),
        createMockContext({
          config: {
            settings: {
              url,
              headers: { foo: 'bar' },
              method: 'PUT',
              timeout: 10000,
            },
          },
          env: testEnv,
          logger: mockLogger,
          id: 'test-api',
        }),
      );

      expect(mockSendServer).toHaveBeenCalledWith(
        url,
        expect.any(String),
        expect.objectContaining({
          headers: { foo: 'bar' },
          method: 'PUT',
          timeout: 10000,
        }),
      );
    });

    test('environment customization', async () => {
      const customSendServer = jest.fn();

      await destination.pushBatch!(
        batchOf([{ event: getEvent('product view') }]),
        createMockContext({
          config: { settings: { url } },
          env: { sendServer: customSendServer },
          logger: mockLogger,
          id: 'test-api',
        }),
      );

      expect(customSendServer).toHaveBeenCalledTimes(1);
      expect(mockSendServer).not.toHaveBeenCalled();
    });

    test('logging', async () => {
      const testLogger = createMockLogger();
      const events = [getEvent('product view'), getEvent('order complete')];

      await destination.pushBatch!(
        batchOf(events.map((e) => ({ event: e }))),
        createMockContext({
          config: { settings: { url, method: 'PUT' } },
          env: testEnv,
          logger: testLogger,
          id: 'test-api',
        }),
      );

      expect(testLogger.debug).toHaveBeenCalledWith(
        'API destination sending batch',
        expect.objectContaining({ url, method: 'PUT', events: 2 }),
      );
    });
  });
});
