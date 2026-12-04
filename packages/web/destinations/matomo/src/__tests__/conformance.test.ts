import path from 'path';
import { conformance } from '@walkeros/collector/dev';
import { page } from '@walkeros/web-core/dev';
import { destinationMatomo } from '..';
import { examples, schemas } from '../dev';

describe('matomo conformance', () => {
  beforeEach(() => {
    jest.useRealTimers();
  });

  it('conforms', async () => {
    await conformance('destination', destinationMatomo, {
      profile: 'vendor-global',
      page,
      examples: examples.step,
      schema: schemas.settings,
      settings: examples.minimal.settings,
      minimal: examples.minimal,
      env: { push: examples.env.push, simulation: examples.env.simulation },
      root: path.join(__dirname, '..', '..'),
      pending: [
        { item: 1, example: 'customDimensions' },
        { item: 1, example: 'customEvent' },
        { item: 1, example: 'ecommerceCartUpdate' },
        { item: 1, example: 'ecommerceOrder' },
        { item: 1, example: 'goalTracking' },
        { item: 1, example: 'init' },
        { item: 1, example: 'pageView' },
        { item: 1, example: 'pageViewWithGoal' },
        { item: 1, example: 'productDetailView' },
        { item: 1, example: 'siteSearch' },
      ],
    });
  });
});
