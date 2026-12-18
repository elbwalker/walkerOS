import type { Destination } from '@walkeros/core';
import path from 'path';
import { startFlow } from '@walkeros/collector';
import { conformance } from '@walkeros/collector/dev';
import { createIngest, getEvent } from '@walkeros/core';
import { destinationCriteo } from '..';
import { examples, schemas } from '../dev';

const IP = '203.0.113.7';
const UA = 'Mozilla/5.0 (quickstart)';
const URL = 'https://www.example.com/';
const B = {
  source: { type: 'browser', platform: 'web', url: URL },
  consent: { marketing: true },
};

describe('criteo conformance', () => {
  beforeEach(() => {
    jest.useRealTimers();
  });

  it('conforms', async () => {
    await conformance('destination', destinationCriteo, {
      profile: 'http',
      env: examples.env,
      examples: examples.step,
      schema: schemas.settings,
      // The step examples' fixture settings (see examples/step.ts).
      settings: { partnerId: 'PARTNER_ID', callerId: 'CALLER_ID' },
      minimal: examples.minimal,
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
      {
        account: '12345',
        id: { mapping_key: 'CALLER_ID' },
        full_url: URL,
        ip: IP,
        useragent: UA,
        events: [{ event: 'viewPage' }],
      },
    ],
    [
      'an order',
      getEvent('order complete', B),
      {
        events: [
          {
            event: 'trackTransaction',
            id: '0rd3r1d',
            item: [
              { id: 'ers', price: 420, quantity: 1 },
              { id: 'cc', price: 42, quantity: 1 },
            ],
          },
        ],
      },
    ],
  ])('the quick start sends %s as published', async (_, event, row) => {
    const sendServer = jest.fn(examples.env.push.sendServer);
    // As published: the minimal example's config is not typed for this package.
    const destinations: Destination.InitDestinations = {
      quickstart: {
        code: destinationCriteo,
        config: {
          ...examples.minimal.config,
          settings: examples.minimal.settings,
        },
        env: { ...examples.env.push, sendServer },
      },
    };
    const { collector } = await startFlow({ destinations });

    const result = await collector.push(event, {
      ingest: { ...createIngest('express'), ip: IP, userAgent: UA },
    });

    expect(result.ok).toBe(true);
    expect(sendServer).toHaveBeenCalledTimes(1);
    expect(JSON.parse(String(sendServer.mock.calls[0][1]))).toMatchObject(row);
  });
});
