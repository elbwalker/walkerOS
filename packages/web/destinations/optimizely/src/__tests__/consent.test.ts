import { startFlow } from '@walkeros/collector';
import type { WalkerOS } from '@walkeros/core';
import { getEvent } from '@walkeros/core';
import { destinationOptimizely } from '..';
import type {
  Env,
  OptimizelyBatchOptions,
  OptimizelyEventDispatcher,
} from '../types';

/** An SDK whose dispatchers record what they send and whose client tracks. */
function recordingEnv() {
  const tracked: string[] = [];
  const sent: Array<[string, unknown]> = [];
  const batch: { options?: OptimizelyBatchOptions } = {};
  const dispatcher = (name: string): OptimizelyEventDispatcher => ({
    dispatchEvent: (request) => {
      sent.push([name, request]);
      return Promise.resolve({ statusCode: 200 });
    },
  });
  const env: Env = {
    optimizely: {
      createInstance: () => ({
        onReady: () => Promise.resolve({ success: true }),
        createUserContext: () => ({
          trackEvent: (eventKey: string) => {
            tracked.push(eventKey);
          },
          setAttribute: () => undefined,
        }),
        close: () => undefined,
      }),
      createPollingProjectConfigManager: () => ({}),
      createBatchEventProcessor: (options) => {
        batch.options = options;
        return {};
      },
      eventDispatcher: dispatcher('default'),
      getSendBeaconEventDispatcher: () => dispatcher('beacon'),
      createLogger: () => ({}),
      createErrorNotifier: () => ({}),
      WARN: {},
    },
  };
  return { env, tracked, sent, batch };
}

async function flow(env: Env, consent?: WalkerOS.Consent) {
  return startFlow({
    destinations: {
      optimizely: {
        code: { ...destinationOptimizely, env },
        config: {
          ...(consent && { consent }),
          settings: { sdkKey: 'key', userId: 'user.id' },
        },
      },
    },
  });
}

describe('optimizely destination consent', () => {
  it('tracks again after a revocation and a new grant', async () => {
    const { env, tracked } = recordingEnv();
    const { elb } = await flow(env, { analytics: true });

    await elb('walker consent', { analytics: true });
    expect((await elb(getEvent('page view'))).ok).toBe(true);
    await elb('walker consent', { analytics: false });
    await elb('walker consent', { analytics: true });
    const after = await elb(getEvent('product view'));

    expect(after.ok).toBe(true);
    expect(after.done?.optimizely).toBeDefined();
    expect(tracked).toEqual(['page view', 'product view']);
  });

  const answered = { statusCode: 200 };
  it.each<
    [string, WalkerOS.Consent | undefined, Array<[string, string]>, object[]]
  >([
    [
      'gated',
      { analytics: true },
      [
        ['default', 'r1'],
        ['beacon', 'r4'],
      ],
      [{}, {}],
    ],
    [
      'ungated',
      undefined,
      [
        ['default', 'r1'],
        ['default', 'r2'],
        ['beacon', 'r3'],
        ['beacon', 'r4'],
      ],
      [answered, answered],
    ],
  ])(
    'checks consent at each dispatch (%s)',
    async (_, consent, sends, revoked) => {
      const { env, sent, batch } = recordingEnv();
      const { elb } = await flow(env, consent);
      await elb('walker consent', { analytics: true });
      await elb(getEvent('page view'));
      const options = batch.options;
      if (!options) throw new Error('no batch event processor created');

      await options.eventDispatcher.dispatchEvent('r1');
      await elb('walker consent', { analytics: false });
      const afterRevoke = await Promise.all([
        options.eventDispatcher.dispatchEvent('r2'),
        options.closingEventDispatcher.dispatchEvent('r3'),
      ]);
      await elb('walker consent', { analytics: true });
      await options.closingEventDispatcher.dispatchEvent('r4');

      expect(afterRevoke).toEqual(revoked);
      expect(sent).toEqual(sends);
    },
  );
});
