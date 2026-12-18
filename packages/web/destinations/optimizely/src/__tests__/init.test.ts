import { startFlow } from '@walkeros/collector';
import { getEvent } from '@walkeros/core';
import { destinationOptimizely } from '..';
import { examples } from '../dev';
import type { OptimizelyBatchOptions, Settings } from '../types';

/** The options init hands createBatchEventProcessor. */
async function batchOptions(
  settings: Partial<Settings>,
): Promise<OptimizelyBatchOptions | undefined> {
  const sdk = examples.env.push.optimizely;
  if (!sdk) throw new Error('examples env has no optimizely');
  let options: OptimizelyBatchOptions | undefined;
  const { elb } = await startFlow({
    destinations: {
      optimizely: {
        code: {
          ...destinationOptimizely,
          env: {
            optimizely: {
              ...sdk,
              createBatchEventProcessor: (given) => {
                options = given;
                return {};
              },
            },
          },
        },
        config: { settings: { sdkKey: 'key', userId: 'user.id', ...settings } },
      },
    },
  });
  await elb(getEvent('page view'));
  return options;
}

describe('optimizely init', () => {
  it.each<Partial<Settings>>([{}, { eventStore: 'localStorage' }])(
    'leaves the SDK its own event store (%j)',
    async (settings) => {
      const options = await batchOptions(settings);
      expect(options).toBeDefined();
      expect(options).not.toHaveProperty('eventStore');
    },
  );

  it('keeps events in memory with eventStore memory', async () => {
    const store = (await batchOptions({ eventStore: 'memory' }))?.eventStore;
    if (!store) throw new Error('no event store passed');

    store.set('k', 'v');
    const read = [store.get('k'), store.getKeys()];
    store.remove('k');

    expect(store.operation).toBe('sync');
    expect([...read, store.getKeys()]).toEqual(['v', ['k'], []]);
  });
});
