import type { Logger } from '@walkeros/core';
import { startFlow } from '@walkeros/collector';
import { getEvent, Level } from '@walkeros/core';
import { destinationOptimizely } from '..';
import type {
  Env,
  OptimizelyErrorHandler,
  OptimizelyLogHandler,
} from '../types';

const WARN = { preset: 'warn' };

/** An SDK that hands back the logger config and the error handler it got. */
function reportingEnv() {
  const given: {
    level?: unknown;
    log?: OptimizelyLogHandler;
    errors?: OptimizelyErrorHandler;
  } = {};
  const env: Env = {
    optimizely: {
      createInstance: () => ({
        onReady: () => Promise.resolve({ success: true }),
        createUserContext: () => ({
          trackEvent: () => undefined,
          setAttribute: () => undefined,
        }),
        close: () => undefined,
      }),
      createPollingProjectConfigManager: () => ({}),
      createBatchEventProcessor: () => ({}),
      eventDispatcher: { dispatchEvent: () => Promise.resolve({}) },
      getSendBeaconEventDispatcher: () => undefined,
      createLogger: ({ level, logHandler }) => {
        given.level = level;
        given.log = logHandler;
        return {};
      },
      createErrorNotifier: (handler) => {
        given.errors = handler;
        return {};
      },
      WARN,
    },
  };
  return { env, given };
}

describe('optimizely SDK reports', () => {
  it.each<
    [
      string,
      (given: ReturnType<typeof reportingEnv>['given']) => void,
      Array<[string, string]>,
    ]
  >([
    [
      'a warning',
      (given) => given.log?.log(2, 'Not tracking user us3r.'),
      [['Optimizely reported a problem', 'Not tracking user [userId].']],
    ],
    [
      'an error',
      (given) =>
        given.errors?.handleError(
          new Error('Failed to dispatch event for us3r'),
        ),
      [
        [
          'Optimizely reported an error',
          'Failed to dispatch event for [userId]',
        ],
      ],
    ],
    ['an info line', (given) => given.log?.log(1, 'info'), []],
  ])('%s', async (_, report, expected) => {
    const lines: Array<[Logger.Level, string, Logger.LogContext]> = [];
    const handler: Logger.Handler = (level, message, context) => {
      lines.push([level, message, context]);
    };
    const { env, given } = reportingEnv();
    const { elb } = await startFlow({
      logger: { handler },
      destinations: {
        optimizely: {
          code: { ...destinationOptimizely, env },
          config: { settings: { sdkKey: 'key', userId: 'user.id' } },
        },
      },
    });
    await elb(getEvent('page view', { user: { id: 'us3r' } }));

    report(given);

    expect(given.level).toBe(WARN);
    expect(
      lines
        .filter(([level]) => level === Level.ERROR)
        .map(([, message, context]) => [message, context]),
    ).toEqual(
      expected.map(([message, error]) => [
        expect.stringContaining(message),
        expect.objectContaining({ code: 'vendor-error', error }),
      ]),
    );
  });
});
