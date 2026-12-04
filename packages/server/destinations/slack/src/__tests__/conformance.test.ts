import path from 'path';
import { conformance } from '@walkeros/collector/dev';
import { destinationSlack } from '..';
import { examples, schemas } from '../dev';

describe('slack conformance', () => {
  beforeEach(() => {
    jest.useRealTimers();
  });

  it('conforms', async () => {
    await conformance('destination', destinationSlack, {
      profile: 'http',
      env: examples.env,
      examples: examples.step,
      schema: schemas.settings,
      settings: examples.minimal.settings,
      minimal: examples.minimal,
      root: path.join(__dirname, '..', '..'),
      pending: [
        { item: 1, example: 'defaultBlocks' },
        { item: 1, example: 'ephemeralMessage' },
        { item: 1, example: 'errorAlert' },
        { item: 1, example: 'purchaseAlert' },
        { item: 1, example: 'threadedCheckoutStep' },
        { item: 1, example: 'welcomeDM' },
      ],
    });
  });
});
