import path from 'path';
import { conformance } from '@walkeros/collector/dev';
import { page } from '@walkeros/web-core/dev';
import { destinationPinterest } from '..';
import { examples, schemas } from '../dev';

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
      pending: [
        { item: 1, example: 'defaultForward' },
        { item: 1, example: 'identifyOnlySilent' },
        { item: 1, example: 'orderCompleteCheckout' },
        { item: 1, example: 'pageViewRename' },
        { item: 1, example: 'productAddToCart' },
        { item: 1, example: 'productViewContent' },
        { item: 1, example: 'siteSearch' },
        { item: 1, example: 'userLoginLead' },
      ],
    });
  });
});
