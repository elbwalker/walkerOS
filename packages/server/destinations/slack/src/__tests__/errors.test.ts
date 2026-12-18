import { startFlow } from '@walkeros/collector';
import type { FailureReason } from '@walkeros/core';
import { getEvent } from '@walkeros/core';
import { destinationSlack } from '..';
import type { Env, Mapping } from '../types';

/** An error shaped as @slack/web-api throws it. */
function sdkError(code: string, fields: Record<string, unknown>): Error {
  return Object.assign(new Error(`Slack SDK error ${code}`), {
    code,
    ...fields,
  });
}

const platform = (error: string) =>
  sdkError('slack_webapi_platform_error', { data: { ok: false, error } });

/** A client whose every call fails with `error`. */
function failingEnv(error: unknown): Env {
  const fail = () => Promise.reject(error);
  return {
    slackClient: {
      chat: { postMessage: fail, postEphemeral: fail },
      conversations: { open: fail },
    },
  };
}

const refused = (error: string, retryable: boolean): FailureReason => ({
  code: 'transport',
  message: `Slack refused the message: ${error}`,
  retryable,
});

describe('slack errors', () => {
  it.each<[string, Partial<Mapping>, unknown, FailureReason]>([
    [
      'channel_not_found',
      {},
      platform('channel_not_found'),
      refused('channel_not_found', false),
    ],
    [
      'invalid_blocks',
      {},
      platform('invalid_blocks'),
      refused('invalid_blocks', false),
    ],
    [
      'internal_error',
      {},
      platform('internal_error'),
      refused('internal_error', true),
    ],
    [
      'rate_limited',
      {},
      platform('rate_limited'),
      refused('rate_limited', true),
    ],
    ['ratelimited', {}, platform('ratelimited'), refused('ratelimited', true)],
    [
      'user_not_found on conversations.open',
      { dm: true, user: 'U1' },
      platform('user_not_found'),
      refused('user_not_found', false),
    ],
    [
      'not_in_channel on chat.postEphemeral',
      { ephemeral: true, user: 'U1' },
      platform('not_in_channel'),
      refused('not_in_channel', false),
    ],
    [
      'HTTP 503',
      {},
      sdkError('slack_webapi_http_error', { statusCode: 503 }),
      {
        code: 'transport',
        message: 'Slack answered HTTP 503',
        status: 503,
        retryable: true,
      },
    ],
    [
      'a 429 the client rejects at once',
      {},
      sdkError('slack_webapi_rate_limited_error', { retryAfter: 30 }),
      {
        code: 'transport',
        message: 'Slack answered HTTP 429',
        status: 429,
        retryable: true,
      },
    ],
    [
      'a request error',
      {},
      sdkError('slack_webapi_request_error', { original: new Error('reset') }),
      { code: 'transport', message: 'Slack request failed', retryable: true },
    ],
    [
      'any other error',
      {},
      new Error('socket hang up'),
      { code: 'transport', message: 'Slack request failed', retryable: true },
    ],
  ])('reports %s', async (_name, rule, error, reason) => {
    const { collector } = await startFlow({
      logger: { level: 'ERROR', handler: () => undefined },
      destinations: {
        slack: {
          code: destinationSlack,
          config: {
            settings: { token: 'xoxb-test', channel: 'C1' },
            mapping: { page: { view: { settings: { text: 'hi', ...rule } } } },
          },
          env: failingEnv(error),
        },
      },
    });

    const result = await collector.push(getEvent('page view'));

    expect(result.failed?.slack?.reason).toEqual(reason);
    await collector.command('shutdown');
  });
});
