import path from 'path';
import { conformance } from '@walkeros/collector/dev';
import { destinationTwitter } from '..';
import { examples, schemas } from '../dev';

describe('twitter conformance', () => {
  beforeEach(() => {
    jest.useRealTimers();
  });

  it('conforms', async () => {
    await conformance('destination', destinationTwitter, {
      profile: 'http',
      env: examples.env,
      examples: examples.step,
      schema: schemas.settings,
      settings: examples.minimal.settings,
      minimal: examples.minimal,
      root: path.join(__dirname, '..', '..'),
      pending: [
        { item: 1, example: 'lead' },
        { item: 1, example: 'purchase' },
        { item: 1, example: 'purchaseWithTwclid' },
      ],
    });
  });
});
