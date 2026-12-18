import type { Destination } from '@walkeros/core';
import { startFlow } from '@walkeros/collector';
import { getEvent } from '@walkeros/core';
import { destinationSlack } from '..';
import { examples } from '../dev';

describe('slack quick start', () => {
  it.each([
    ['page view', getEvent('page view'), 0],
    ['order complete', getEvent('order complete'), 1],
  ])('posts %s %i time(s)', async (_name, event, calls) => {
    const sendServer = jest.fn(async () => ({}));
    // As published: the minimal example's config is not typed for this package.
    const destinations: Destination.InitDestinations = {
      slack: {
        code: destinationSlack,
        config: {
          ...examples.minimal.config,
          settings: examples.minimal.settings,
        },
        env: { sendServer },
      },
    };
    const { collector } = await startFlow({
      logger: { level: 'ERROR', handler: () => undefined },
      destinations,
    });

    await collector.push(event);

    expect(sendServer).toHaveBeenCalledTimes(calls);
    await collector.command('shutdown');
  });
});
