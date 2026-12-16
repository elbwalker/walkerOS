import type { Ingest, Mapping, WalkerOS } from '@walkeros/core';
import {
  clone,
  createIngest,
  getEvent,
  isArray,
  isObject,
  Logger,
  StepError,
} from '@walkeros/core';
import { startFlow } from '@walkeros/collector';
import { GoogleAuth } from 'google-auth-library';
import { destinationDataManager } from '..';
import { examples } from '../dev';
import type { Env, Rule, Rules } from '../types';

// Only the init row creates a client: it must fail without reaching Google.
jest.mock('google-auth-library');

type Line = [level: Logger.Level, message: string, context: unknown];

function isRule(value: unknown): value is Rule {
  return isObject(value);
}

const rule = examples.step.purchase.mapping;
const mapping = isRule(rule) ? { order: { complete: rule } } : undefined;

/** The purchase rule with more mapped keys. */
function purchaseWith(extra: Mapping.Map): Rules | undefined {
  if (!isRule(rule)) return undefined;
  if (typeof rule.data !== 'object' || isArray(rule.data)) return undefined;
  const data = { map: { ...rule.data.map, ...extra } };
  return { order: { complete: { ...rule, data } } };
}

const event = getEvent('order complete', {
  id: 'ev-1',
  data: { id: 'ORD-1', value: 9.5, currency: 'EUR' },
});

const googleAnalytics = {
  operatingAccount: {
    accountId: '123456789',
    accountType: 'GOOGLE_ANALYTICS_PROPERTY',
  },
  productDestinationId: 'G-ABC123',
};
const ga4Settings = { destinations: [googleAnalytics] };
const pageView = getEvent('page view', {
  id: 'ev-ga',
  timestamp: 1700000000000,
  consent: { analytics: true },
  user: {
    id: 'user-abc',
    device: 'k3x9q2m4p7r1s8t0',
    session: 's1x2y3z4a5b6c7d8',
    screenSize: '1920x1080',
  },
  source: {
    type: 'express',
    platform: 'server',
    url: 'https://www.example.com/shop?utm_source=news',
    referrer: 'https://www.google.com/',
  },
});

/** One push through a real collector; the destination's env is the seam. */
async function run(
  env: Env,
  config: {
    timeout?: number;
    mapping?: Rules;
    data?: Mapping.Data;
    settings?: Record<string, unknown>;
    level?: 'ERROR' | 'WARN';
  } = {},
  input = event,
  ingest?: Partial<Ingest>,
) {
  const { level = 'ERROR', ...destinationConfig } = config;
  const lines: Line[] = [];
  const handler: Logger.Handler = (level, message, context) => {
    lines.push([level, message, context]);
  };
  const { collector } = await startFlow({
    logger: { level, handler },
    destinations: {
      datamanager: {
        code: destinationDataManager,
        config: {
          settings: examples.minimal.settings,
          mapping,
          ...destinationConfig,
        },
        env,
      },
    },
  });
  const result = await collector.push(
    input,
    ingest ? { ingest: { ...createIngest('test'), ...ingest } } : undefined,
  );
  await collector.command('shutdown');
  return { result, lines };
}

function envWith(sendServer: Env['sendServer']): Env {
  const env = clone(examples.env.push);
  env.sendServer = sendServer;
  return env;
}

/** The body of the one request. */
function sent(sendServer: jest.Mock) {
  expect(sendServer).toHaveBeenCalledTimes(1);
  return JSON.parse(sendServer.mock.calls[0][1]);
}

const accepted = () =>
  jest.fn().mockResolvedValue({ data: { requestId: 'r-1' } });

describe('delivery', () => {
  const realFetch = globalThis.fetch;

  beforeEach(() => {
    globalThis.fetch = jest.fn(() => {
      throw new Error('a test reached the network');
    });
  });

  afterEach(() => {
    globalThis.fetch = realFetch;
  });

  it.each([
    ['not JSON', '<html>'],
    ['JSON null', null],
  ])('a 2xx body that is %s fails, not retried', async (_, data) => {
    const { result } = await run(
      envWith(jest.fn().mockResolvedValue({ data })),
    );

    expect(result.failed?.datamanager?.reason).toMatchObject({
      code: 'transport',
      retryable: false,
      message: 'Data Manager answered with an unreadable body',
    });
  });

  it('an empty 2xx body is accepted', async () => {
    const { result } = await run(
      envWith(jest.fn().mockResolvedValue({ data: '' })),
    );

    expect(result.done?.datamanager).toBeDefined();
    expect(result.done?.datamanager?.data).toBeUndefined();
  });

  it.each([
    [
      'a documented warning',
      [
        {
          reason: 'WARNING_REASON_INVALID_CLIENT_ID',
          description: 'The client ID is invalid.',
          field: 'events.events[0].client_id',
        },
      ],
      'WARNING_REASON_INVALID_CLIENT_ID at events.events[0].client_id',
      ['The client ID is invalid.'],
    ],
    [
      'only unsafe warnings',
      [
        {
          reason: 'WARNING_REASON_INVALID_CLIENT_ID',
          description: 'The client ID is invalid.',
          field: 'events.events[0].clientId <jane@example.com>',
        },
        { reason: 'reason of jane@example.com' },
      ],
      '2 field warnings',
      ['The client ID is invalid.', 'jane@example.com'],
    ],
  ])(
    "Google's field warnings go on one ERROR line, the event counts: %s",
    async (_, fieldWarnings, error, unsafe) => {
      const { result, lines } = await run(
        envWith(
          jest
            .fn()
            .mockResolvedValue({ data: { requestId: 'r-1', fieldWarnings } }),
        ),
      );

      expect(result.done?.datamanager).toBeDefined();
      const errors = lines.filter(([level]) => level === Logger.Level.ERROR);
      expect(errors).toHaveLength(1);
      const [[, message, context]] = errors;
      expect(message).toMatch(/^Google accepted the event and dropped fields/);
      expect(context).toMatchObject({ code: 'field-warning', error });
      const recorded = JSON.stringify(lines);
      for (const text of unsafe) expect(recorded).not.toContain(text);
    },
  );

  it("returns Google's request id", async () => {
    const { result } = await run(
      envWith(jest.fn().mockResolvedValue({ data: { requestId: 'r-1' } })),
    );

    expect(result.done?.datamanager?.data).toEqual({ requestId: 'r-1' });
  });

  it.each([
    [409, 'ABORTED'],
    [503, 'UNAVAILABLE'],
  ])('a %i %s refusal is retried', async (status, rpcStatus) => {
    const { result } = await run(
      envWith(
        jest.fn().mockRejectedValue(
          new StepError(`HTTP ${status}`, {
            code: 'transport',
            status,
            body: { error: { code: status, status: rpcStatus, message: 'x' } },
          }),
        ),
      ),
    );

    expect(result.failed?.datamanager?.reason).toMatchObject({
      code: 'transport',
      status,
      retryable: true,
      message: `Data Manager API error (${status} ${rpcStatus})`,
    });
    expect(result.failed?.datamanager?.error).toHaveProperty(
      'body.error.status',
      rpcStatus,
    );
  });

  it('a network error is retried', async () => {
    const { result } = await run(
      envWith(
        jest
          .fn()
          .mockRejectedValue(
            new StepError('fetch failed (ECONNREFUSED)', { code: 'transport' }),
          ),
      ),
    );

    expect(result.failed?.datamanager?.reason).toMatchObject({
      code: 'transport',
      retryable: true,
    });
  });

  it('a failed header request keeps its reason', async () => {
    const env = envWith(jest.fn());
    env.authClient = {
      getRequestHeaders: jest
        .fn()
        .mockRejectedValue(new Error('invalid_grant')),
    };

    const { result } = await run(env);

    expect(result.failed?.datamanager?.reason).toMatchObject({
      code: 'transport',
      retryable: true,
      message: 'Data Manager authentication failed',
    });
  });

  it("sends the auth library's headers and the destination timeout", async () => {
    const sendServer = jest
      .fn()
      .mockResolvedValue({ data: { requestId: 'r-1' } });
    const env = envWith(sendServer);
    env.authClient = {
      getRequestHeaders: async () =>
        new Headers({
          authorization: 'Bearer t',
          'x-goog-user-project': 'my-project',
        }),
    };

    await run(env, { timeout: 2500 });

    expect(sendServer).toHaveBeenCalledTimes(1);
    expect(sendServer).toHaveBeenCalledWith(
      'https://datamanager.googleapis.com/v1/events:ingest',
      expect.any(String),
      {
        headers: {
          authorization: 'Bearer t',
          'x-goog-user-project': 'my-project',
        },
        timeout: 2500,
      },
    );
  });

  it('an init failure names the credential path', async () => {
    jest
      .mocked(GoogleAuth.prototype.getClient)
      .mockRejectedValue(new Error('Could not load the default credentials'));
    const env = envWith(jest.fn());
    env.authClient = undefined;

    const { result } = await run(env);

    expect(result.failed?.datamanager?.reason).toMatchObject({
      code: 'config',
      message:
        'Data Manager could not create an auth client from Application Default Credentials (GOOGLE_APPLICATION_CREDENTIALS, gcloud auth application-default login or the Google Cloud metadata server)',
    });
  });

  it('values it cannot send go on one ERROR line, the event is delivered', async () => {
    const sendServer = jest
      .fn()
      .mockResolvedValue({ data: { requestId: 'r-1' } });
    const dropRule: Rule = {
      data: {
        map: {
          transactionId: 'data.id',
          email: 'user.email',
          conversionValue: { value: '149.99' },
          firstName: { value: 'Jane' },
          additionalEventParameters: { map: { page: 'data.id' } },
        },
      },
    };

    const { result, lines } = await run(
      envWith(sendServer),
      { mapping: { order: { complete: dropRule } } },
      getEvent('order complete', {
        id: 'ev-1',
        data: { id: 'ORD-1' },
        user: { email: 'buyer@example.com' },
      }),
    );

    expect(result.done?.datamanager).toBeDefined();
    const [sent] = JSON.parse(sendServer.mock.calls[0][1]).events;
    expect(sent.userData.userIdentifiers).toEqual([
      { emailAddress: expect.stringMatching(/^[0-9a-f]{64}$/) },
    ]);
    expect(sent).not.toHaveProperty('conversionValue');

    const errors = lines.filter(([level]) => level === Logger.Level.ERROR);
    expect(errors).toHaveLength(1);
    const [[, message, context]] = errors;
    expect(message).toMatch(/^Data Manager did not send some mapped values/);
    expect(context).toMatchObject({
      code: 'not-sent',
      step: 'destination.datamanager',
    });
    expect(context).toHaveProperty(
      'error',
      expect.stringContaining('conversionValue (not a number)'),
    );
    expect(context).toHaveProperty(
      'error',
      expect.stringContaining(
        'additionalEventParameters (not sent by this destination)',
      ),
    );
    expect(context).toHaveProperty(
      'error',
      expect.stringContaining(
        'address (missing lastName, regionCode, postalCode)',
      ),
    );
    const recorded = JSON.stringify(lines);
    expect(recorded).not.toContain('buyer@example.com');
    expect(recorded).not.toContain('149.99');
  });

  const GRANTED = 'CONSENT_GRANTED';
  const DENIED = 'CONSENT_DENIED';

  it.each<
    [string, Record<string, unknown>, Mapping.Map, WalkerOS.Consent, unknown]
  >([
    [
      'marketing on the default map',
      {},
      {},
      { marketing: true },
      { adUserData: GRANTED, adPersonalization: GRANTED },
    ],
    [
      'no marketing on the default map',
      {},
      {},
      { analytics: true },
      { adUserData: DENIED, adPersonalization: DENIED },
    ],
    [
      'como true is the default map',
      { como: true },
      {},
      { marketing: true },
      { adUserData: GRANTED, adPersonalization: GRANTED },
    ],
    [
      'an own map',
      { como: { ads: ['ad_user_data', 'ad_personalization'] } },
      {},
      { ads: true },
      { adUserData: GRANTED, adPersonalization: GRANTED },
    ],
    [
      'a key the event does not grant',
      { como: { ads: ['ad_user_data'], personal: ['ad_personalization'] } },
      {},
      { ads: true },
      { adUserData: GRANTED, adPersonalization: DENIED },
    ],
    [
      'a field the map does not name',
      { como: { ads: 'ad_user_data' } },
      {},
      { ads: true },
      { adUserData: GRANTED },
    ],
    ['como false', { como: false }, {}, { marketing: true }, undefined],
    [
      'a mapped boolean wins',
      {},
      { adPersonalization: { value: false } },
      { marketing: true },
      { adUserData: GRANTED, adPersonalization: DENIED },
    ],
    [
      'a mapped boolean with como false',
      { como: false },
      { adUserData: { value: true } },
      {},
      { adUserData: GRANTED },
    ],
  ])(
    'ad consent through como: %s',
    async (_, settings, extra, consent, expected) => {
      const sendServer = accepted();

      await run(
        envWith(sendServer),
        {
          settings: { ...examples.minimal.settings, ...settings },
          mapping: purchaseWith(extra),
        },
        { ...event, consent },
      );

      expect(sent(sendServer).events[0].consent).toEqual(expected);
    },
  );

  describe('Google Analytics events', () => {
    const noClientId =
      'Data Manager needs a client ID for a Google Analytics web event: map clientId, or leave it unset and set user.device';
    const { device, ...withoutDevice } = pageView.user;

    it.each<[string, Record<string, unknown>, WalkerOS.Event, object]>([
      [
        'nothing set',
        ga4Settings,
        pageView,
        {
          done: true,
          clientId: '669192948.1999348588',
          userId: 'user-abc',
          warnings: [],
        },
      ],
      [
        'a set client ID',
        { ...ga4Settings, clientId: { value: '1234567890.1761581763' } },
        pageView,
        { done: true, clientId: '1234567890.1761581763', warnings: [] },
      ],
      [
        'a set _ga value',
        { ...ga4Settings, clientId: { value: 'GA1.1.1234567890.1761581763' } },
        pageView,
        {
          done: true,
          clientId: 'GA1.1.1234567890.1761581763',
          warnings: [],
        },
      ],
      [
        'another user value',
        { ...ga4Settings, clientId: 'user.device' },
        pageView,
        {
          done: true,
          clientId: device,
          warnings: [
            'Google limits crossed: clientId (not two numbers or a _ga value)',
          ],
        },
      ],
      [
        'a set user ID',
        { ...ga4Settings, userId: { value: 'crm-1001' } },
        pageView,
        { done: true, userId: 'crm-1001' },
      ],
      [
        'no device',
        ga4Settings,
        { ...pageView, user: withoutDevice },
        {
          done: false,
          requests: 0,
          reason: {
            code: 'missing-input',
            retryable: false,
            message: noClientId,
          },
        },
      ],
      [
        'a blank device',
        ga4Settings,
        { ...pageView, user: { ...pageView.user, device: '  ' } },
        {
          done: false,
          requests: 0,
          reason: {
            code: 'missing-input',
            retryable: false,
            message: noClientId,
          },
        },
      ],
      [
        'an app stream',
        {
          ...ga4Settings,
          eventSource: 'APP',
          appInstanceId: { value: 'app-1' },
        },
        pageView,
        { done: true, clientId: undefined, appInstanceId: 'app-1' },
      ],
      [
        'a user ID switched off',
        { ...ga4Settings, userId: false },
        pageView,
        { done: true, userId: undefined },
      ],
      [
        'Google Ads only',
        examples.minimal.settings,
        getEvent('order complete', {
          ...event,
          user: pageView.user,
          source: pageView.source,
        }),
        {
          done: true,
          clientId: undefined,
          params: undefined,
          screenWidth: undefined,
        },
      ],
    ])('identity: %s', async (_, settings, input, expected) => {
      const sendServer = accepted();

      const { result, lines } = await run(
        envWith(sendServer),
        { level: 'WARN', settings },
        input,
      );

      const [body] = sendServer.mock.calls.map(([, sent]) => JSON.parse(sent));
      const sentEvent = body?.events[0];
      expect({
        done: Boolean(result.done?.datamanager),
        reason: result.failed?.datamanager?.reason,
        requests: sendServer.mock.calls.length,
        clientId: sentEvent?.clientId,
        userId: sentEvent?.userId,
        appInstanceId: sentEvent?.appInstanceId,
        params: sentEvent?.additionalEventParameters,
        screenWidth: sentEvent?.eventDeviceInfo?.screenWidth,
        warnings: lines
          .filter(([level]) => level === Logger.Level.WARN)
          .map(([, message]) => message),
      }).toMatchObject(expected);
    });

    it.each<[string, { data?: Mapping.Data; mapping?: Rules }, object]>([
      [
        'a userId gated in config.data',
        {
          data: {
            map: { userId: { key: 'user.id', consent: { marketing: true } } },
          },
        },
        { done: true, requests: 1, userId: undefined },
      ],
      [
        'a userId gated in a fallback list',
        {
          data: [
            {
              map: {
                userId: { key: 'user.id', consent: { marketing: true } },
              },
            },
          ],
        },
        { done: true, requests: 1, userId: undefined },
      ],
      [
        'a params key gated in the rule',
        {
          mapping: {
            page: {
              view: {
                data: {
                  map: {
                    params: {
                      map: {
                        session_id: {
                          key: 'user.session',
                          consent: { marketing: true },
                        },
                      },
                    },
                  },
                },
              },
            },
          },
        },
        { done: true, params: ['page_location', 'page_referrer'] },
      ],
      [
        'a device key gated in config.data',
        {
          data: {
            map: {
              device: {
                map: {
                  screenWidth: {
                    key: 'data.width',
                    consent: { marketing: true },
                  },
                },
              },
            },
          },
        },
        { done: true, device: ['screenHeight'] },
      ],
      [
        'a clientId gated in the rule',
        {
          mapping: {
            page: {
              view: {
                data: {
                  map: {
                    clientId: {
                      key: 'user.device',
                      consent: { marketing: true },
                    },
                  },
                },
              },
            },
          },
        },
        {
          done: false,
          requests: 0,
          reason: {
            code: 'missing-input',
            retryable: false,
            message: noClientId,
          },
        },
      ],
    ])(
      'a key the mapping names gets no default: %s',
      async (_, config, expected) => {
        const sendServer = accepted();

        const { result } = await run(
          envWith(sendServer),
          { settings: ga4Settings, ...config },
          pageView,
        );

        const [body] = sendServer.mock.calls.map(([, sent]) =>
          JSON.parse(sent),
        );
        expect({
          done: Boolean(result.done?.datamanager),
          reason: result.failed?.datamanager?.reason,
          requests: sendServer.mock.calls.length,
          userId: body?.events[0].userId,
          params: body?.events[0].additionalEventParameters?.map(
            ({ parameterName }: { parameterName: string }) => parameterName,
          ),
          device: Object.keys(body?.events[0].eventDeviceInfo ?? {}),
        }).toMatchObject(expected);
      },
    );

    const sessionParameter = {
      parameterName: 'session_id',
      value: '625562634846502',
    };
    const pageParameters = [
      {
        parameterName: 'page_location',
        value: 'https://www.example.com/shop?utm_source=news',
      },
      { parameterName: 'page_referrer', value: 'https://www.google.com/' },
    ];
    const screen = { screenWidth: 1920, screenHeight: 1080 };

    it('a page view goes out as a GA4 event', async () => {
      const sendServer = accepted();

      await run(envWith(sendServer), { settings: ga4Settings }, pageView);

      expect(sent(sendServer).events[0]).toEqual({
        eventTimestamp: '2023-11-14T22:13:20.000Z',
        clientId: '669192948.1999348588',
        userId: 'user-abc',
        eventName: 'page_view',
        additionalEventParameters: [sessionParameter, ...pageParameters],
        eventDeviceInfo: screen,
        consent: {
          adUserData: 'CONSENT_DENIED',
          adPersonalization: 'CONSENT_DENIED',
        },
        eventSource: 'WEB',
      });
    });

    it('a mapped session_id wins', async () => {
      const sendServer = accepted();
      const params = { map: { session_id: { value: '1761581763' } } };

      await run(
        envWith(sendServer),
        {
          settings: ga4Settings,
          mapping: { page: { view: { data: { map: { params } } } } },
        },
        pageView,
      );

      expect(sent(sendServer).events[0].additionalEventParameters).toEqual([
        { parameterName: 'session_id', value: '1761581763' },
        ...pageParameters,
      ]);
    });

    it.each<[string, Rules | undefined, WalkerOS.Event, string]>([
      [
        'a rule name',
        { page: { view: { name: 'Page View Custom' } } },
        pageView,
        'Page View Custom',
      ],
      [
        'a mapped eventName',
        {
          page: {
            view: { data: { map: { eventName: { value: 'my_view' } } } },
          },
        },
        pageView,
        'my_view',
      ],
      [
        'a name Google reserves',
        undefined,
        getEvent('session start', { user: pageView.user }),
        'session_start',
      ],
    ])('event names: %s', async (_, rules, input, eventName) => {
      const sendServer = accepted();

      await run(
        envWith(sendServer),
        { settings: ga4Settings, mapping: rules },
        input,
      );

      expect(sent(sendServer).events[0].eventName).toBe(eventName);
    });

    it('params, user properties, device and location', async () => {
      const sendServer = accepted();
      const map = {
        params: {
          map: {
            in_stock: { value: true },
            tier: { value: 'gold' },
            stock_left: { value: 3 },
          },
        },
        userProperties: {
          map: {
            customerType: { value: 'RETURNING' },
            tier: { value: 'gold' },
          },
        },
        device: { map: { languageCode: { value: 'de' } } },
      };

      await run(
        envWith(sendServer),
        {
          settings: {
            ...ga4Settings,
            location: {
              regionCode: 'ingest.country',
              subdivisionCode: 'ingest.region',
            },
          },
          mapping: { page: { view: { data: { map } } } },
        },
        pageView,
        { country: 'DE', region: 'DE-BY' },
      );

      const [sentEvent] = sent(sendServer).events;
      expect(sentEvent.additionalEventParameters).toEqual([
        sessionParameter,
        ...pageParameters,
        { parameterName: 'in_stock', value: 'true' },
        { parameterName: 'tier', value: 'gold' },
        { parameterName: 'stock_left', value: '3' },
      ]);
      expect(sentEvent.userProperties).toEqual({
        customerType: 'RETURNING',
        additionalUserProperties: [{ propertyName: 'tier', value: 'gold' }],
      });
      expect(sentEvent.eventDeviceInfo).toEqual({
        ...screen,
        languageCode: 'de',
      });
      expect(sentEvent.eventLocation).toEqual({
        regionCode: 'DE',
        subdivisionCode: 'DE-BY',
      });
    });

    it('the IP and user agent stay home', async () => {
      const sendServer = accepted();
      const client = { ip: '203.0.113.9', userAgent: 'TestAgent/1.0' };

      await run(
        envWith(sendServer),
        { settings: ga4Settings },
        { ...pageView, user: { ...pageView.user, ...client } },
        client,
      );

      expect(sent(sendServer).events[0].eventDeviceInfo).toEqual(screen);
      const [[, body]] = sendServer.mock.calls;
      expect(body).not.toContain(client.ip);
      expect(body).not.toContain(client.userAgent);
    });

    it('keys without a field stay on the not-sent line', async () => {
      const sendServer = accepted();
      const map = {
        device: {
          map: {
            ipAddress: { value: '203.0.113.9' },
            color: { value: 'red' },
          },
        },
        params: { value: 'x' },
      };

      const { result, lines } = await run(
        envWith(sendServer),
        {
          settings: ga4Settings,
          mapping: { page: { view: { data: { map } } } },
        },
        pageView,
      );

      expect(result.done?.datamanager).toBeDefined();
      expect(sent(sendServer).events[0].eventDeviceInfo).toEqual(screen);
      const errors = lines.filter(([level]) => level === Logger.Level.ERROR);
      expect(errors).toHaveLength(1);
      expect(errors[0][2]).toMatchObject({
        code: 'not-sent',
        error:
          'params (not an object), device.ipAddress (not sent by this destination), device.color (not sent by this destination)',
      });
    });

    it("Google's limits are sent and named on one WARN line", async () => {
      const sendServer = accepted();
      const userId = 'u'.repeat(257);
      const eventName = 'e'.repeat(41);
      const map = {
        eventName: { value: eventName },
        transactionId: { value: 'T1' },
        currency: { value: 'eur' },
        params: {
          map: {
            value: { value: 9.5 },
            currency: { value: 'EUR' },
            transaction_id: { value: 'T1' },
            tags: { set: [{ value: 'a' }] },
            session_id: { value: 'abc' },
          },
        },
        userProperties: { map: { tier: { value: { a: 1 } } } },
        cartData: { value: { items: [{ unitPrice: 1 }] } },
        device: {
          map: { screenWidth: { value: '1920' }, model: { value: 7 } },
        },
      };

      const { result, lines } = await run(
        envWith(sendServer),
        {
          level: 'WARN',
          settings: {
            ...ga4Settings,
            clientId: { value: 'not-a-ga-id' },
            userId: { value: userId },
            location: { city: { value: 5 } },
          },
          mapping: { page: { view: { data: { map } } } },
        },
        pageView,
      );

      expect(result.done?.datamanager).toBeDefined();
      expect(sent(sendServer).events[0]).toMatchObject({
        transactionId: 'T1',
        clientId: 'not-a-ga-id',
        userId,
        currency: 'eur',
        cartData: { items: [{ unitPrice: 1 }] },
        eventName,
        additionalEventParameters: [
          { parameterName: 'session_id', value: 'abc' },
          ...pageParameters,
          { parameterName: 'value', value: '9.5' },
          { parameterName: 'currency', value: 'EUR' },
          { parameterName: 'transaction_id', value: 'T1' },
          { parameterName: 'tags', value: ['a'] },
        ],
        userProperties: {
          additionalUserProperties: [{ propertyName: 'tier', value: { a: 1 } }],
        },
        eventLocation: { city: 5 },
        eventDeviceInfo: { screenWidth: '1920', screenHeight: 1080, model: 7 },
      });
      const warnings = lines.filter(([level]) => level === Logger.Level.WARN);
      expect(warnings).toHaveLength(1);
      const [[, message]] = warnings;
      const prefix = 'Google limits crossed: ';
      expect(message.startsWith(prefix)).toBe(true);
      // An entry holds ', ' only inside its parentheses.
      const named = message.slice(prefix.length).split(/, (?![^(]*\))/);
      expect(named.sort()).toEqual(
        [
          'clientId (not two numbers or a _ga value)',
          'userId (over 256 characters)',
          'location.city (not a string)',
          'eventName (over 40 characters)',
          'currency (not three upper-case letters)',
          'params.value (use conversionValue)',
          'params.currency (use currency)',
          'params.transaction_id (use transactionId)',
          'params.tags (not a string, number or boolean)',
          'params.session_id (not an integer)',
          'userProperties.tier (not a string, number or boolean)',
          'cartData.items[0] (missing itemId, quantity)',
          'device.screenWidth (not an integer)',
          'device.model (not a string)',
        ].sort(),
      );
      const recorded = JSON.stringify(lines);
      expect(recorded).not.toContain(userId);
      expect(recorded).not.toContain('not-a-ga-id');
    });
  });

  describe('per product', () => {
    const googleAds = {
      operatingAccount: { accountId: '1234567890', accountType: 'GOOGLE_ADS' },
      productDestinationId: '987654321',
    };
    type Destinations = Array<typeof googleAds | typeof googleAnalytics>;

    /** The rule of both tables: Google Analytics needs an event name. */
    const ruleFor = (destinations: Destinations, extra: Mapping.Map = {}) => ({
      order: {
        complete: {
          data: {
            map: {
              transactionId: 'data.id',
              clientId: { value: '123.456' },
              eventName: {
                value: destinations.includes(googleAnalytics)
                  ? 'sign_up'
                  : 'purchase',
              },
              ...extra,
            },
          },
        },
      },
    });

    const sentEvents = (sendServer: jest.Mock) =>
      sendServer.mock.calls.map(([, body]) => JSON.parse(body).events[0]);

    it.each<[string, Destinations, number | undefined, object]>([
      [
        'Google Ads without an id',
        [googleAds],
        undefined,
        {
          done: false,
          reason: {
            code: 'missing-input',
            message:
              'transactionId is required for a Google Ads destination: map the order ID your Google tag sends, or the event id for a conversion only the server reports',
          },
          sent: [],
        },
      ],
      [
        'Google Analytics only without an id',
        [googleAnalytics],
        undefined,
        { done: true, reason: undefined, sent: [undefined] },
      ],
      [
        'Google Ads with a number id',
        [googleAds],
        1234,
        { done: true, reason: undefined, sent: ['1234'] },
      ],
      [
        'Google Ads and Google Analytics without an id',
        [googleAds, googleAnalytics],
        undefined,
        { done: false, reason: { code: 'missing-input' }, sent: [] },
      ],
    ])(
      'transactionId per product: %s',
      async (_, destinations, id, expected) => {
        const sendServer = jest
          .fn()
          .mockResolvedValue({ data: { requestId: 'r-1' } });

        const { result } = await run(
          envWith(sendServer),
          { settings: { destinations }, mapping: ruleFor(destinations) },
          getEvent('order complete', {
            id: 'ev-1',
            data: id === undefined ? {} : { id },
          }),
        );

        expect({
          done: Boolean(result.done?.datamanager),
          reason: result.failed?.datamanager?.reason,
          sent: sentEvents(sendServer).map((sent) => sent.transactionId),
        }).toMatchObject(expected);
      },
    );

    it.each<
      [
        string,
        Destinations,
        Record<string, unknown>,
        Mapping.Map,
        Partial<Ingest> | undefined,
        unknown,
      ]
    >([
      [
        'Google Ads fills both',
        [googleAds],
        {},
        {},
        undefined,
        { ipAddress: '203.0.113.42', userAgent: 'UA/1' },
      ],
      [
        'Google Analytics only fills neither',
        [googleAnalytics],
        {},
        {},
        { ip: '198.51.100.9', userAgent: 'UA/2' },
        undefined,
      ],
      [
        'Google Analytics only sends a set ip',
        [googleAnalytics],
        { ip: 'event.user.ip' },
        {},
        undefined,
        { ipAddress: '203.0.113.42' },
      ],
      [
        'Google Analytics only sends a mapped ipAddress',
        [googleAnalytics],
        {},
        { ipAddress: { value: '198.51.100.7' } },
        undefined,
        { ipAddress: '198.51.100.7' },
      ],
      [
        'Google Ads and Google Analytics fill both',
        [googleAds, googleAnalytics],
        {},
        {},
        undefined,
        { ipAddress: '203.0.113.42', userAgent: 'UA/1' },
      ],
    ])(
      'IP and user agent per product: %s',
      async (_, destinations, settings, extra, ingest, eventDeviceInfo) => {
        const sendServer = jest
          .fn()
          .mockResolvedValue({ data: { requestId: 'r-1' } });

        await run(
          envWith(sendServer),
          {
            settings: { destinations, ...settings },
            mapping: ruleFor(destinations, extra),
          },
          getEvent('order complete', {
            id: 'ev-1',
            data: { id: 'ORD-1' },
            user: { ip: '203.0.113.42', userAgent: 'UA/1' },
          }),
          ingest,
        );

        const [sent] = sentEvents(sendServer);
        expect(sent.eventDeviceInfo).toEqual(eventDeviceInfo);
      },
    );
  });
});
