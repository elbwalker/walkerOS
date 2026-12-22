import { startFlow } from '@walkeros/collector';
import { getEvent } from '@walkeros/core';
import { destinationKlaviyo } from '..';
import { examples } from '../dev';
import { recording } from './support';

describe('klaviyo quick start', () => {
  it.each([
    ['waits without consent', {}, 'consent', 0],
    ['sends with marketing consent', { marketing: true }, undefined, 1],
  ])('%s', async (_name, consent, queued, sent) => {
    const { events, env } = recording();
    const { collector } = await startFlow({
      destinations: {
        klaviyo: {
          code: destinationKlaviyo,
          config: {
            settings: examples.minimal.settings,
            consent: examples.minimal.config?.consent,
          },
          env,
        },
      },
    });

    const result = await collector.push(
      getEvent('product view', { user: { email: 'a@x.com' }, consent }),
    );

    expect(result.queued?.klaviyo?.reason?.code).toBe(queued);
    expect(events).toHaveLength(sent);
  });
});
