import type { Destination } from '@walkeros/core';
import path from 'path';
import { startFlow } from '@walkeros/collector';
import { conformance, runExamples } from '@walkeros/collector/dev';
import { createIngest, getEvent } from '@walkeros/core';
import { destinationBing } from '..';
import { examples, schemas } from '../dev';

const IP = '203.0.113.7';
const UA = 'Mozilla/5.0 (quickstart)';
const URL = 'https://www.example.com/';
const B = {
  source: { type: 'browser', platform: 'web', url: URL },
  consent: { marketing: true },
};
const USER = {
  clientIpAddress: IP,
  clientUserAgent: UA,
  anonymousId: 'c00k13',
};

describe('bing conformance', () => {
  beforeEach(() => {
    jest.useRealTimers();
  });

  it('conforms', async () => {
    await conformance('destination', destinationBing, {
      profile: 'http',
      env: examples.env,
      examples: examples.step,
      schema: schemas.settings,
      settings: examples.minimal.settings,
      minimal: examples.minimal,
      root: path.join(__dirname, '..', '..'),
    });
  });

  it('counts the quantity in the add to cart value', async () => {
    const { addToCartQuantity } = examples.step;
    await runExamples(
      'destination',
      destinationBing,
      { addToCartQuantity },
      { settings: examples.minimal.settings, env: examples.env },
    );
  });

  it.each([
    [
      'a page view',
      getEvent('page view', {
        ...B,
        user: { device: 'c00k13', session: 's3ss10n' },
      }),
      { eventType: 'pageLoad', eventSourceUrl: URL },
      undefined,
    ],
    [
      'an order',
      getEvent('order complete', B),
      {
        eventType: 'custom',
        customData: { value: 462, currency: 'EUR', transactionId: '0rd3r1d' },
      },
      'purchase',
    ],
  ])(
    'the quick start sends %s as published',
    async (_, event, row, eventName) => {
      const sendServer = jest.fn(examples.env.push.sendServer);
      // As published: the minimal example's config is not typed for this package.
      const destinations: Destination.InitDestinations = {
        quickstart: {
          code: destinationBing,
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
      const [sent] = JSON.parse(String(sendServer.mock.calls[0][1])).data;
      expect(sent).toMatchObject(row);
      expect(sent.eventName).toBe(eventName);
      expect(sent.userData).toEqual(USER);
    },
  );
});
