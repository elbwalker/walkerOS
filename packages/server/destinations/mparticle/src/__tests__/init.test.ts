import { startFlow } from '@walkeros/collector';
import { getEvent, Logger } from '@walkeros/core';
import { destinationMParticle } from '..';
import { examples } from '../dev';
import type { Settings } from '../types';

/** The WARN lines of one push through a real collector. */
async function warnings(settings: Partial<Settings>): Promise<string[]> {
  const lines: string[] = [];
  const { collector } = await startFlow({
    logger: {
      level: 'WARN',
      handler: (level, message) => {
        if (level === Logger.Level.WARN) lines.push(message);
      },
    },
    destinations: {
      mparticle: {
        code: destinationMParticle,
        config: { settings: { ...examples.minimal.settings, ...settings } },
        env: examples.env.push,
      },
    },
  });
  await collector.push(getEvent('page view', { timestamp: Date.now() }));
  await collector.command('shutdown');
  return lines;
}

it('warns once at init while its test setting is on', async () => {
  expect(await warnings({ environment: 'development' })).toEqual([
    'mParticle environment is development: mParticle records these events as development data',
  ]);
  expect(await warnings({})).toEqual([]);
});
