import type { WalkerOS } from '@walkeros/core';
import type { DestinationAPI } from '.';
import { destinationAPI } from '.';
import { startFlow } from '@walkeros/collector';
import {
  clone,
  createEvent,
  createMockContext,
  createMockLogger,
  getEvent,
  isObject,
} from '@walkeros/core';
import { examples } from './dev';

describe('Destination API', () => {
  const mockSendWeb = jest.fn(); //.mockImplementation(console.log);

  let destination: DestinationAPI.Destination;
  let event: WalkerOS.Event;
  const url = 'https://api.example.com/';

  // Create test environment using clone and modify sendWeb function
  const testEnv = clone(examples.env.push);
  testEnv.sendWeb = mockSendWeb;

  // Mock logger
  const mockLogger = createMockLogger();

  beforeEach(async () => {
    jest.clearAllMocks();

    destination = jest.requireActual('.').default;
    event = createEvent();
    await startFlow();
  });

  test('push', () => {
    destination.push(
      event,
      createMockContext({
        config: { settings: { url } },
        env: testEnv,
        logger: mockLogger,
        id: 'test-api',
      }),
    );
    expect(mockSendWeb).toHaveBeenCalledTimes(1);

    const [calledUrl, calledData, calledOptions] = mockSendWeb.mock.calls[0];
    expect(calledUrl).toBe(url);
    expect(JSON.parse(calledData)).toEqual(event);
    expect(calledOptions).toEqual(
      expect.objectContaining({
        transport: 'fetch',
      }),
    );
  });

  test('environment customization', () => {
    const customSendWeb = jest.fn();
    const customEnv = { sendWeb: customSendWeb };

    destination.push(
      event,
      createMockContext({
        config: { settings: { url } },
        env: customEnv,
        logger: mockLogger,
        id: 'test-api',
      }),
    );

    expect(customSendWeb).toHaveBeenCalledTimes(1);
    expect(customSendWeb).toHaveBeenCalledWith(
      url,
      JSON.stringify(event),
      expect.objectContaining({ transport: 'fetch' }),
    );

    // Verify mockSendWeb was not called
    expect(mockSendWeb).not.toHaveBeenCalled();
  });

  test('transform', () => {
    destination.push(
      event,
      createMockContext({
        config: { settings: { url, transform: () => 'transformed' } },
        env: testEnv,
        logger: mockLogger,
        id: 'test-api',
      }),
    );
    expect(mockSendWeb).toHaveBeenCalledWith(
      url,
      'transformed',
      expect.objectContaining({}),
    );
  });

  test('headers', () => {
    destination.push(
      event,
      createMockContext({
        config: { settings: { url, headers: { foo: 'bar' } } },
        env: testEnv,
        logger: mockLogger,
        id: 'test-api',
      }),
    );
    expect(mockSendWeb).toHaveBeenCalledWith(
      url,
      expect.any(String),
      expect.objectContaining({
        headers: expect.objectContaining({ foo: 'bar' }),
      }),
    );
  });

  test('method', () => {
    destination.push(
      event,
      createMockContext({
        config: { settings: { url, method: 'POST' } },
        env: testEnv,
        logger: mockLogger,
        id: 'test-api',
      }),
    );
    expect(mockSendWeb).toHaveBeenCalledWith(
      url,
      expect.any(String),
      expect.objectContaining({
        method: 'POST',
      }),
    );
  });

  test('event entity action', () => {
    destination.push(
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

    expect(mockSendWeb).toHaveBeenCalledWith(
      url,
      JSON.stringify(event),
      expect.any(Object),
    );
  });

  describe('traceparent', () => {
    test('adds header from event trace and id', () => {
      destination.push(
        event,
        createMockContext({
          config: { settings: { url } },
          env: testEnv,
          logger: mockLogger,
          id: 'test-api',
        }),
      );

      const [, , calledOptions] = mockSendWeb.mock.calls[0];
      expect(calledOptions.headers).toEqual({
        traceparent: `00-${event.source.trace}-${event.id}-01`,
      });
    });

    test('preserves a user-configured traceparent', () => {
      const traceparent =
        '00-11111111111111111111111111111111-2222222222222222-01';

      destination.push(
        event,
        createMockContext({
          config: { settings: { url, headers: { traceparent } } },
          env: testEnv,
          logger: mockLogger,
          id: 'test-api',
        }),
      );

      const [, , calledOptions] = mockSendWeb.mock.calls[0];
      expect(calledOptions.headers.traceparent).toBe(traceparent);
    });

    test('preserves a user-configured traceparent in any casing', () => {
      const userValue =
        '00-11111111111111111111111111111111-2222222222222222-01';

      destination.push(
        event,
        createMockContext({
          config: { settings: { url, headers: { Traceparent: userValue } } },
          env: testEnv,
          logger: mockLogger,
          id: 'test-api',
        }),
      );

      const [, , calledOptions] = mockSendWeb.mock.calls[0];
      expect(calledOptions.headers).toEqual({ Traceparent: userValue });
    });

    test('omits header when event has no trace', () => {
      const noTrace = createEvent();
      delete noTrace.source.trace;

      destination.push(
        noTrace,
        createMockContext({
          config: { settings: { url } },
          env: testEnv,
          logger: mockLogger,
          id: 'test-api',
        }),
      );

      const [, , calledOptions] = mockSendWeb.mock.calls[0];
      expect(calledOptions.headers?.traceparent).toBeUndefined();
    });

    test('merges the added traceparent with other user headers', () => {
      destination.push(
        event,
        createMockContext({
          config: { settings: { url, headers: { foo: 'bar' } } },
          env: testEnv,
          logger: mockLogger,
          id: 'test-api',
        }),
      );

      const [, , calledOptions] = mockSendWeb.mock.calls[0];
      expect(calledOptions.headers).toEqual({
        foo: 'bar',
        traceparent: `00-${event.source.trace}-${event.id}-01`,
      });
    });
  });

  describe('init', () => {
    test('throws when url missing', () => {
      expect(() =>
        destination.init!(
          createMockContext({
            config: {},
            env: testEnv,
            logger: mockLogger,
            id: 'test-api',
          }),
        ),
      ).toThrow('API destination needs settings.url');
    });

    test('succeeds when url provided', () => {
      expect(() =>
        destination.init!(
          createMockContext({
            config: { settings: { url } },
            env: testEnv,
            logger: mockLogger,
            id: 'test-api',
          }),
        ),
      ).not.toThrow();
    });

    test.each<[DestinationAPI.InitSettings, string]>([
      [
        { headers: { 'X-Key': 'public' } },
        'API destination cannot send settings.headers with transport beacon',
      ],
      [
        { method: 'PUT' },
        'API destination cannot send method PUT with transport beacon',
      ],
      [
        { credentials: 'omit' },
        'API destination cannot set settings.credentials with transport beacon',
      ],
    ])('a beacon fails the start with %j', async (settings, message) => {
      const sendWeb = jest.fn();
      const { collector } = await startFlow({
        destinations: {
          api: {
            // Loaded with startFlow; `destination` comes from reset modules
            // with a StepError class of its own.
            code: destinationAPI,
            config: { settings: { url, transport: 'beacon', ...settings } },
            env: { sendWeb },
          },
        },
      });

      const result = await collector.push(getEvent('page view'));

      expect(result.failed?.api?.reason).toMatchObject({
        code: 'config',
        message,
      });
      expect(sendWeb).not.toHaveBeenCalled();
    });

    test.each<'beacon' | 'xhr'>(['beacon', 'xhr'])(
      'transport %s without config.consent writes one ERROR',
      (transport) => {
        const logger = createMockLogger();
        const init = (consent?: WalkerOS.Consent) =>
          destination.init!(
            createMockContext({
              config: { settings: { url, transport }, consent },
              env: testEnv,
              logger,
              id: 'test-api',
            }),
          );

        init({ analytics: true });
        expect(logger.error).not.toHaveBeenCalled();

        init();
        expect(logger.error).toHaveBeenCalledTimes(1);
        expect(logger.error).toHaveBeenCalledWith(
          expect.stringContaining(`transport ${transport}`),
        );
      },
    );
  });

  describe('cookies and referrer', () => {
    const oldFetch = window.fetch;
    const fetchMock = jest.fn().mockResolvedValue({
      ok: true,
      status: 200,
      type: 'basic',
      text: () => Promise.resolve(''),
    });

    beforeEach(() => {
      Object.defineProperty(window, 'fetch', {
        value: fetchMock,
        writable: true,
        configurable: true,
      });
    });

    afterEach(() => {
      Object.defineProperty(window, 'fetch', {
        value: oldFetch,
        writable: true,
        configurable: true,
      });
    });

    test.each<[DestinationAPI.InitSettings, RequestInit]>([
      [{}, { credentials: 'omit', referrerPolicy: 'no-referrer' }],
      [
        { credentials: 'include', referrerPolicy: 'origin' },
        { credentials: 'include', referrerPolicy: 'origin' },
      ],
    ])('fetch with %j sends %j', async (settings, expected) => {
      const { collector } = await startFlow({
        destinations: {
          api: {
            code: destination,
            config: { settings: { url, ...settings } },
          },
        },
      });

      await collector.push(getEvent('page view'));

      expect(fetchMock).toHaveBeenCalledWith(
        url,
        expect.objectContaining(expected),
      );
      await collector.command('shutdown');
    });
  });

  describe('pushBatch', () => {
    test('sends array of events', () => {
      const events = [
        getEvent('product view'),
        createEvent({ name: 'product click' }),
      ];
      const batch = {
        key: 'product view',
        events,
        data: [],
        entries: events.map((event) => ({ event })),
      };

      destination.pushBatch!(
        batch,
        createMockContext({
          config: { settings: { url } },
          env: testEnv,
          logger: mockLogger,
          id: 'test-api',
        }),
      );

      expect(mockSendWeb).toHaveBeenCalledTimes(1);
      const [calledUrl, calledData] = mockSendWeb.mock.calls[0];
      expect(calledUrl).toBe(url);
      expect(JSON.parse(calledData)).toEqual(events);
    });

    test('sends entry data when present, raw event otherwise', () => {
      const e0 = getEvent('product view');
      const e1 = createEvent({ name: 'product click' });
      const mapped = { custom: 'data1' };
      const batch = {
        key: 'product view',
        events: [e0, e1],
        data: [mapped],
        entries: [
          { event: e0, rule: { data: 'data' }, data: mapped },
          { event: e1 },
        ],
      };

      destination.pushBatch!(
        batch,
        createMockContext({
          config: { settings: { url } },
          env: testEnv,
          logger: mockLogger,
          id: 'test-api',
        }),
      );

      expect(mockSendWeb).toHaveBeenCalledTimes(1);
      const [, calledData] = mockSendWeb.mock.calls[0];
      expect(JSON.parse(calledData)).toEqual([mapped, e1]);
    });

    test('delivers every entry when some have mapped data and some do not', () => {
      const e0 = getEvent('product view');
      const e1 = createEvent({ name: 'product click' });
      const mapped = { mapped: 1 };
      const batch = {
        key: 'product view',
        events: [e0, e1], // derived back-compat view
        data: [mapped], // compacted, length 1 -- the bug condition
        // Entry 1 has the mapped data; the compacted `data[0]` would otherwise
        // cross-assign it to e0 and drop e1.
        entries: [
          { event: e0 },
          { event: e1, rule: { data: 'data' }, data: mapped },
        ],
      };

      destination.pushBatch!(
        batch,
        createMockContext({
          config: { settings: { url } },
          env: testEnv,
          logger: mockLogger,
          id: 'test-api',
        }),
      );

      expect(mockSendWeb).toHaveBeenCalledTimes(1);
      const [, calledData] = mockSendWeb.mock.calls[0];
      expect(JSON.parse(calledData)).toEqual([e0, mapped]);
    });

    test('leaves out an entry whose data mapping resolved to nothing', async () => {
      const sendWeb = jest.fn();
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
            env: { sendWeb },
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

      expect(sendWeb).toHaveBeenCalledTimes(1);
      expect(sendWeb.mock.calls[0][1]).toBe(
        JSON.stringify([{ email: 'a@example.com' }]),
      );
      await collector.command('shutdown');
    });

    test('leaves out an entry whose rule is silent', async () => {
      const sendWeb = jest.fn();
      const { collector } = await startFlow({
        destinations: {
          api: {
            code: destination,
            config: {
              settings: { url },
              batch: { size: 10, wait: 60_000 },
              mapping: { page: { view: { silent: true } } },
            },
            env: { sendWeb },
          },
        },
      });

      await collector.push(getEvent('page view'));
      await collector.push(getEvent('product view'));
      await collector.command('flush');

      expect(sendWeb).toHaveBeenCalledTimes(1);
      const sent: unknown = JSON.parse(sendWeb.mock.calls[0][1]);
      expect(
        Array.isArray(sent) &&
          sent.map((item) => (isObject(item) ? item.name : undefined)),
      ).toEqual(['product view']);
      await collector.command('shutdown');
    });

    test.each([
      ['push', undefined],
      ['batch', { size: 10, wait: 60_000 }],
    ])(
      'leaves a removed field out of the event it sends (%s)',
      async (_, batch) => {
        const sendWeb = jest.fn();
        const { collector } = await startFlow({
          destinations: {
            api: {
              code: destination,
              config: {
                settings: { url },
                batch,
                mapping: { product: { view: { remove: ['user.email'] } } },
              },
              env: { sendWeb },
            },
          },
        });

        await collector.push(
          getEvent('product view', { user: { email: 'person@example.com' } }),
        );
        await collector.command('flush');

        expect(sendWeb).toHaveBeenCalledTimes(1);
        const body: string = sendWeb.mock.calls[0][1];
        expect(body).toContain('product view');
        expect(body).not.toContain('person@example.com');
        await collector.command('shutdown');
      },
    );

    test('applies transform to each batch item', () => {
      const events = [
        getEvent('product view'),
        createEvent({ name: 'product click' }),
      ];
      const batch = {
        key: 'product view',
        events,
        data: [],
        entries: events.map((event) => ({ event })),
      };

      const transform = jest.fn((data) =>
        JSON.stringify({ transformed: true, original: data }),
      ) as DestinationAPI.Transform;

      destination.pushBatch!(
        batch,
        createMockContext({
          config: { settings: { url, transform } },
          env: testEnv,
          logger: mockLogger,
          id: 'test-api',
        }),
      );

      expect(transform).toHaveBeenCalledTimes(2);
      expect(mockSendWeb).toHaveBeenCalledTimes(1);
      const [, calledData] = mockSendWeb.mock.calls[0];
      const parsed = JSON.parse(calledData);
      expect(parsed).toHaveLength(2);
      expect(parsed[0]).toEqual({
        transformed: true,
        original: events[0],
      });
    });

    test('sends a JSON array of the transformed bodies, not of strings', () => {
      const events = [
        getEvent('product view'),
        createEvent({ name: 'product click' }),
      ];
      const batch = {
        key: 'product view',
        events,
        data: [],
        entries: events.map((event) => ({ event })),
      };
      const transform: DestinationAPI.Transform = (data) =>
        JSON.stringify({ name: isObject(data) ? data.name : undefined });

      destination.pushBatch!(
        batch,
        createMockContext({
          config: { settings: { url, transform } },
          env: testEnv,
          logger: mockLogger,
          id: 'test-api',
        }),
      );

      expect(mockSendWeb.mock.calls[0][1]).toBe(
        '[{"name":"product view"},{"name":"product click"}]',
      );
    });

    test.each([
      ['plain text', '["plain text"]'],
      ['42', '["42"]'],
    ])(
      'keeps a transformed body %s that is no JSON object as a string item',
      (text, expected) => {
        const events = [getEvent('product view')];
        const batch = {
          key: 'product view',
          events,
          data: [],
          entries: events.map((event) => ({ event })),
        };

        destination.pushBatch!(
          batch,
          createMockContext({
            config: { settings: { url, transform: () => text } },
            env: testEnv,
            logger: mockLogger,
            id: 'test-api',
          }),
        );

        expect(mockSendWeb.mock.calls[0][1]).toBe(expected);
      },
    );
  });
});
