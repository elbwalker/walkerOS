import type { Destination } from '@walkeros/core';
import path from 'path';
import { startFlow } from '@walkeros/collector';
import { conformance } from '@walkeros/collector/dev';
import { clone, getEvent } from '@walkeros/core';
import { page } from '@walkeros/web-core/dev';
import { destinationPinterest } from '..';
import { examples, schemas } from '../dev';
import type { Pintrk } from '../types';

const URL = 'https://www.example.com/';
const B = {
  source: { type: 'browser', platform: 'web', url: URL },
  consent: { marketing: true },
};

describe('pinterest conformance', () => {
  beforeEach(() => {
    jest.useRealTimers();
  });

  it('conforms', async () => {
    await conformance('destination', destinationPinterest, {
      profile: 'vendor-global',
      page,
      examples: examples.step,
      schema: schemas.settings,
      settings: {
        apiKey: '2612345678901',
        pageview: true,
      },
      minimal: examples.minimal,
      env: { push: examples.env.push, simulation: examples.env.simulation },
      root: path.join(__dirname, '..', '..'),
    });
  });

  it.each([
    [
      'a page view',
      getEvent('page view', {
        ...B,
        user: { device: 'c00k13', session: 's3ss10n' },
      }),
      [],
    ],
    [
      'an order',
      getEvent('order complete', B),
      [
        [
          'track',
          'checkout',
          { value: 462, order_id: '0rd3r1d', currency: 'EUR' },
        ],
      ],
    ],
  ])('the quick start sends %s as published', async (_, event, rows) => {
    const calls: unknown[][] = [];
    const env = clone(examples.env.push);
    const pintrk: Pintrk = Object.assign(
      (...args: unknown[]) => {
        calls.push(args);
      },
      { queue: [], version: '3.0' },
    );
    env.window.pintrk = pintrk;
    // As published: the minimal example's config is not typed for this package.
    const destinations: Destination.InitDestinations = {
      quickstart: {
        code: destinationPinterest,
        config: {
          ...examples.minimal.config,
          settings: examples.minimal.settings,
        },
        env,
      },
    };
    const { collector } = await startFlow({ destinations });

    const result = await collector.push(event);

    expect(result.ok).toBe(true);
    // Init's load and page calls are init.test.ts's.
    const sent = calls.filter(
      ([command]) => !['load', 'page'].includes(String(command)),
    );
    expect(sent).toMatchObject(rows);
  });
});
