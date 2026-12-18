import { startFlow } from '@walkeros/collector';
import { clone, getEvent, Level } from '@walkeros/core';
import { destinationGtag } from '..';
import { examples } from '../dev';
import type { GA4Settings } from '../types';

/** The WARN lines of one push through a real collector. */
async function warnings(ga4: GA4Settings): Promise<string[]> {
  const lines: string[] = [];
  const env = clone(examples.env.push);
  env.window.gtag = jest.fn();
  const { elb } = await startFlow({
    logger: {
      level: 'WARN',
      handler: (level, message) => {
        if (level === Level.WARN) lines.push(message);
      },
    },
    destinations: {
      gtag: {
        code: { ...destinationGtag, env },
        config: { settings: { ga4 } },
      },
    },
  });
  await elb(getEvent('page view'));
  return lines;
}

it('warns once at init while its test setting is on', async () => {
  const ga4 = { measurementId: 'G-XXXXXXXXXX' };
  expect(await warnings({ ...ga4, debug: true })).toEqual([
    'GA4 debug is on: GA4 records these events and also shows them in DebugView',
  ]);
  expect(await warnings(ga4)).toEqual([]);
});
