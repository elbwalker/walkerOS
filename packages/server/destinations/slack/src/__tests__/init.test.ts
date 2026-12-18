jest.mock('@slack/web-api', () => ({
  __esModule: true,
  WebClient: class {
    constructor(
      public token: string,
      public opts: unknown,
    ) {}
  },
}));

import { createEvent, createMockContext } from '@walkeros/core';
import { destinationSlack } from '..';
import { SettingsSchema } from '../schemas';
import type { Settings } from '../types';

const logger = {
  log: jest.fn(),
  info: jest.fn(),
  warn: jest.fn(),
  error: jest.fn(),
  debug: jest.fn(),
  throw: jest.fn((msg: string) => {
    throw new Error(msg);
  }),
};

describe('init', () => {
  beforeEach(() => jest.clearAllMocks());

  it('throws when neither token nor webhookUrl is provided', () => {
    expect(() =>
      destinationSlack.init!({
        config: { settings: {} },
        logger,
        id: 'test',
      } as never),
    ).toThrow(/token or webhookUrl/i);
  });

  it('throws when both token and webhookUrl are provided', () => {
    expect(() =>
      destinationSlack.init!({
        config: {
          settings: {
            token: 'xoxb-abc',
            webhookUrl: 'https://hooks.slack.com/services/x/y/z',
          },
        },
        logger,
        id: 'test',
      } as never),
    ).toThrow(/not both/i);
  });

  it('creates a WebClient when token is provided (no env mock)', () => {
    const result = destinationSlack.init!({
      config: { settings: { token: 'xoxb-abc', channel: '#alerts' } },
      logger,
      id: 'test',
      env: {},
    } as never) as { settings: Settings };

    expect(result.settings._client).toBeDefined();
  });

  it('skips WebClient creation in webhook mode', () => {
    const result = destinationSlack.init!({
      config: {
        settings: { webhookUrl: 'https://hooks.slack.com/services/x/y/z' },
      },
      logger,
      id: 'test',
      env: {},
    } as never) as { settings: Settings };

    expect(result.settings._client).toBeUndefined();
  });

  /** The options init gave the full client and the one-attempt client. */
  function clientOptions(
    settings: Partial<Settings>,
    timeout?: number,
  ): { full: unknown; once: unknown } {
    const result = destinationSlack.init!({
      config: {
        timeout,
        settings: { token: 'xoxb-abc', channel: '#alerts', ...settings },
      },
      logger,
      id: 'test',
      env: {},
    } as never) as { settings: Settings };
    const opts = (client: unknown) => (client as { opts: unknown }).opts;
    return {
      full: opts(result.settings._client),
      once: opts(result.settings._clientOnce),
    };
  }

  it.each([
    [10000, { timeout: 2500, wait: 1000 }],
    [4000, { timeout: 1000, wait: 400 }],
  ])(
    'retries only inside config.timeout %i',
    (timeout, { timeout: attempt, wait }) => {
      expect(clientOptions({}, timeout)).toEqual({
        full: {
          timeout: attempt,
          rejectRateLimitedCalls: true,
          retryConfig: {
            retries: 2,
            factor: 1,
            minTimeout: wait,
            maxTimeout: wait,
          },
        },
        once: {
          timeout: attempt,
          rejectRateLimitedCalls: true,
          retryConfig: { retries: 0 },
        },
      });
    },
  );

  it("sends once with retryConfig 'none'", () => {
    const once = {
      timeout: 2500,
      rejectRateLimitedCalls: true,
      retryConfig: { retries: 0 },
    };
    expect(clientOptions({ retryConfig: 'none' })).toEqual({
      full: once,
      once,
    });
  });

  it('offers the retry policies default and none', () => {
    expect(SettingsSchema.shape.retryConfig.unwrap().options).toEqual([
      'default',
      'none',
    ]);
  });
});

describe('push', () => {
  afterEach(() => jest.useRealTimers());

  /** A client whose conversations.open takes `openMs` on the fake clock. */
  function mockClient(openMs = 0) {
    return {
      conversations: {
        open: jest.fn(async () => {
          jest.advanceTimersByTime(openMs);
          return { ok: true, channel: { id: 'D1' } };
        }),
      },
      chat: {
        postMessage: jest.fn(async () => ({ ok: true })),
        postEphemeral: jest.fn(async () => ({ ok: true })),
      },
    };
  }

  // At the default 10 s, a call with the full retry takes up to 9.5 s and
  // one attempt up to 2.5 s.
  function pushWith(rule: Record<string, unknown>, openMs = 0) {
    jest.useFakeTimers();
    const full = mockClient(openMs);
    const once = mockClient();
    const pushed = destinationSlack.push(
      createEvent(),
      createMockContext({
        config: {
          settings: {
            token: 'xoxb-abc',
            channel: 'C1',
            _client: full,
            _clientOnce: once,
          },
        },
        rule: { settings: { text: 'hi', ...rule } },
      }) as never,
    );
    return { full, once, pushed };
  }

  it.each([
    ['the full client while its whole retry fits', 400, 'full'],
    ['one attempt once the whole retry no longer fits', 600, 'once'],
    ['one attempt while exactly one still fits', 7500, 'once'],
  ] as const)('posts a DM with %s (open %i ms)', async (_, openMs, poster) => {
    const clients = pushWith({ dm: true, user: 'U1' }, openMs);
    await clients.pushed;
    expect(clients.full.conversations.open).toHaveBeenCalledTimes(1);
    expect(clients[poster].chat.postMessage).toHaveBeenCalledWith(
      expect.objectContaining({ channel: 'D1' }),
    );
    const other = poster === 'full' ? clients.once : clients.full;
    expect(other.chat.postMessage).not.toHaveBeenCalled();
  });

  it('does not post a DM once not even one attempt fits', async () => {
    const { full, once, pushed } = pushWith({ dm: true, user: 'U1' }, 7600);
    await expect(pushed).rejects.toMatchObject({
      code: 'timeout',
      retryable: true,
    });
    expect(full.conversations.open).toHaveBeenCalledTimes(1);
    expect(full.chat.postMessage).not.toHaveBeenCalled();
    expect(once.chat.postMessage).not.toHaveBeenCalled();
  });

  it('posts to a channel with the full client only', async () => {
    const { full, once, pushed } = pushWith({});
    await pushed;
    expect(full.chat.postMessage).toHaveBeenCalledWith(
      expect.objectContaining({ channel: 'C1' }),
    );
    expect(once.chat.postMessage).not.toHaveBeenCalled();
    expect(once.conversations.open).not.toHaveBeenCalled();
  });
});
