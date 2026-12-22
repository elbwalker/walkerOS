import type { Logger } from '@walkeros/core';
import type * as Unified from '@amplitude/unified';
import type { UnifiedClient } from '@amplitude/unified';
import { startFlow } from '@walkeros/collector';
import { getEvent, isArray, isObject, isString, Level } from '@walkeros/core';
import { mockScriptDocument } from '@walkeros/web-core/dev';
import { destinationAmplitude } from '..';

type BodyMethod<K extends keyof Response> = ReturnType<
  Extract<Response[K], () => unknown>
>;

/** A Response for jsdom, which has no fetch API of its own. */
class FakeResponse implements Response {
  readonly headers = new Headers();
  readonly redirected = false;
  readonly url = '';
  readonly body = null;
  readonly bodyUsed = false;
  readonly statusText = '';
  readonly type: ResponseType = 'basic';
  readonly ok: boolean;

  constructor(
    private readonly content: string,
    readonly status = 200,
  ) {
    this.ok = status >= 200 && status < 300;
  }

  clone(): Response {
    return new FakeResponse(this.content, this.status);
  }
  text(): Promise<string> {
    return Promise.resolve(this.content);
  }
  json(): Promise<unknown> {
    return Promise.resolve(JSON.parse(this.content));
  }
  arrayBuffer(): BodyMethod<'arrayBuffer'> {
    return Promise.reject(new Error('unsupported'));
  }
  blob(): BodyMethod<'blob'> {
    return Promise.reject(new Error('unsupported'));
  }
  bytes(): BodyMethod<'bytes'> {
    return Promise.reject(new Error('unsupported'));
  }
  formData(): BodyMethod<'formData'> {
    return Promise.reject(new Error('unsupported'));
  }
}

// The real @amplitude/unified, with the client the destination creates kept.
const mockClients: UnifiedClient[] = [];
jest.mock('@amplitude/unified', () => {
  const actual = jest.requireActual<typeof Unified>('@amplitude/unified');
  return {
    ...actual,
    createInstance: () => {
      const client = actual.createInstance();
      mockClients.push(client);
      return client;
    },
  };
});

describe('amplitude destination on the real SDK', () => {
  const fetchBefore = globalThis.fetch;
  const requests: string[] = [];
  const bodies: string[] = [];

  beforeEach(() => {
    mockClients.length = 0;
    bodies.length = 0;
    // The SDK's own timers (remote config, flush) run for real; the network
    // is a stub that answers every request as taken.
    jest.useRealTimers();
    globalThis.fetch = async (input, init) => {
      requests.push(String(input));
      if (isString(init?.body)) bodies.push(init.body);
      return new FakeResponse('{"code":200}');
    };
  });

  /** The event types the uploads carried, per API key. */
  function sentPerKey(): Record<string, string[]> {
    const sent: Record<string, string[]> = {};
    for (const body of bodies) {
      const upload: unknown = JSON.parse(body);
      if (!isObject(upload) || !isString(upload.api_key)) continue;
      const events = isArray(upload.events) ? upload.events : [];
      for (const event of events)
        if (isObject(event) && isString(event.event_type))
          (sent[upload.api_key] ||= []).push(event.event_type);
    }
    return sent;
  }

  afterEach(() => {
    globalThis.fetch = fetchBefore;
  });

  it('starts analytics alone with apiKey only: no ERROR line, its options applied, no plugin', async () => {
    const levels: Logger.Level[] = [];
    const { elb } = await startFlow({
      // The default level: only ERROR lines reach the handler.
      logger: { handler: (level) => levels.push(level) },
      destinations: {
        amplitude: {
          code: destinationAmplitude,
          config: {
            settings: { apiKey: 'a1b2c3d4e5f6789012345678abcdef12' },
            env: { document: mockScriptDocument() },
          },
        },
      },
    });

    expect((await elb(getEvent('page view'))).ok).toBe(true);

    expect(levels.filter((level) => level === Level.ERROR)).toEqual([]);
    expect(mockClients).toHaveLength(1);
    const [client] = mockClients;
    // Options passed as the user id would show up here.
    expect(client.getUserId()).toBeUndefined();
    expect(client.experiment()).toBeUndefined();
    expect(client.sessionReplay()).toBeUndefined();
    // Only analytics hosts are asked: its remote config and its event API.
    expect(
      requests.filter(
        (url) =>
          !url.startsWith('https://sr-client-cfg.amplitude.com/config/') &&
          !url.startsWith('https://api2.amplitude.com/'),
      ),
    ).toEqual([]);
  });

  it('two destinations with two accounts on two instance names each send only to their own', async () => {
    const env = { document: mockScriptDocument() };
    const { elb } = await startFlow({
      destinations: {
        a: {
          code: destinationAmplitude,
          config: {
            settings: {
              apiKey: 'aaaaaaaaaa000000000000000000000a',
              instanceName: 'a',
            },
            mapping: { page: { view: { name: 'a view' } } },
            env,
          },
        },
        b: {
          code: destinationAmplitude,
          config: {
            settings: {
              apiKey: 'bbbbbbbbbb000000000000000000000b',
              instanceName: 'b',
            },
            mapping: { page: { view: { name: 'b view' } } },
            env,
          },
        },
      },
    });

    expect((await elb(getEvent('page view'))).ok).toBe(true);
    await Promise.all(mockClients.map((client) => client.flush().promise));

    expect(sentPerKey()).toMatchObject({
      aaaaaaaaaa000000000000000000000a: ['a view'],
      bbbbbbbbbb000000000000000000000b: ['b view'],
    });
  });

  it('a revocation opts out only the client of the destination it gates', async () => {
    const env = { document: mockScriptDocument() };
    const { elb } = await startFlow({
      destinations: {
        ungated: {
          code: destinationAmplitude,
          config: {
            settings: { apiKey: 'cccccccccc000000000000000000000c' },
            env,
          },
        },
        gated: {
          code: destinationAmplitude,
          config: {
            consent: { analytics: true },
            settings: {
              apiKey: 'dddddddddd000000000000000000000d',
              instanceName: 'gated',
            },
            env,
          },
        },
      },
    });

    // The ungated destination starts first, the gated one on the grant.
    await elb(getEvent('page view'));
    await elb('walker consent', { analytics: true });
    await elb(getEvent('page view'));
    await elb('walker consent', { analytics: false });

    expect(mockClients.map((client) => client.getOptOut())).toEqual([
      false,
      true,
    ]);
  });

  it('refused upload: one ERROR line', async () => {
    globalThis.fetch = async () =>
      new FakeResponse('{"code":400,"error":"Invalid API key: bad"}', 400);
    const lines: Array<[string, unknown]> = [];
    let resolveLine: () => void = () => {};
    const line = new Promise<void>((resolve) => (resolveLine = resolve));
    const { elb } = await startFlow({
      logger: {
        handler: (level, message, context) => {
          if (level !== Level.ERROR) return;
          lines.push([message, context]);
          resolveLine();
        },
      },
      destinations: {
        amplitude: {
          code: destinationAmplitude,
          config: {
            settings: { apiKey: 'bad', flushQueueSize: 1 },
            env: { document: mockScriptDocument() },
          },
        },
      },
    });

    expect((await elb(getEvent('page view'))).ok).toBe(true);
    expect((await elb(getEvent('page view'))).ok).toBe(true);
    await line;
    await Promise.all(mockClients.map((client) => client.flush().promise));

    expect(lines).toEqual([
      [
        expect.stringMatching(/^Amplitude did not take the event/),
        expect.objectContaining({
          code: 'vendor-error',
          status: 400,
          event: 'page view',
          error: 'Invalid API key: bad',
        }),
      ],
    ]);
  });

  it('a destination whose init never ran fails its push as not ready', async () => {
    const { elb } = await startFlow({
      destinations: {
        amplitude: {
          code: destinationAmplitude,
          config: {
            init: true,
            settings: { apiKey: 'eeeeeeeeee000000000000000000000e' },
          },
        },
      },
    });

    const result = await elb(getEvent('page view'));

    expect(result.failed?.amplitude?.error).toMatchObject({
      code: 'not-ready',
    });
    expect(mockClients).toEqual([]);
  });
});
