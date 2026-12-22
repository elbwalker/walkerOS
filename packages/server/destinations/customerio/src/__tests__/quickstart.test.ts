import { startFlow } from '@walkeros/collector';
import { getEvent } from '@walkeros/core';
import { destinationCustomerIo } from '..';
import { examples } from '../dev';
import { recording } from './support';

describe('customerio quick start', () => {
  it.each([
    ['waits without consent', {}, 'consent', 0],
    ['tracks with marketing consent', { marketing: true }, undefined, 1],
  ])('%s', async (_name, consent, queued, tracked) => {
    const { calls, trackClient } = recording();
    const { collector } = await startFlow({
      destinations: {
        customerio: {
          code: destinationCustomerIo,
          config: {
            settings: examples.minimal.settings,
            consent: examples.minimal.config?.consent,
          },
          env: { trackClient },
        },
      },
    });

    const result = await collector.push(
      getEvent('product view', { user: { id: 'us3r' }, consent }),
    );

    expect(result.queued?.customerio?.reason?.code).toBe(queued);
    expect(calls.filter(([name]) => name === 'track')).toHaveLength(tracked);
    if (!tracked) expect(calls).toEqual([]);
  });
});
