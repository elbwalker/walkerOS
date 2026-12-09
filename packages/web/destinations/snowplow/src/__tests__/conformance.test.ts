import path from 'path';
import { conformance } from '@walkeros/collector/dev';
import { page } from '@walkeros/web-core/dev';
import { destinationSnowplow } from '..';
import { examples, schemas } from '../dev';

describe('snowplow conformance', () => {
  beforeEach(() => {
    jest.useRealTimers();
  });

  it('conforms', async () => {
    await conformance('destination', destinationSnowplow, {
      profile: 'vendor-global',
      page,
      examples: examples.step,
      schema: schemas.settings,
      settings: {
        collectorUrl: 'https://collector.example.com',
        pageViewEvent: 'page view',
        activityTracking: { minimumVisitLength: 30, heartbeatDelay: 10 },
      },
      minimal: examples.minimal,
      env: { push: examples.env.push, simulation: examples.env.simulation },
      root: path.join(__dirname, '..', '..'),
      pending: [
        { item: 1, example: 'addToCart' },
        { item: 1, example: 'checkoutStep' },
        { item: 1, example: 'contextLoop' },
        { item: 1, example: 'init' },
        { item: 1, example: 'pageView' },
        { item: 1, example: 'productView' },
        { item: 1, example: 'promoView' },
        { item: 1, example: 'structuredEvent' },
        { item: 1, example: 'transaction' },
        { item: 12, example: '*' },
      ],
    });
  });
});
