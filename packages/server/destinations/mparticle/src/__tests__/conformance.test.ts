import path from 'path';
import { conformance } from '@walkeros/collector/dev';
import { destinationMParticle } from '..';
import { examples, schemas } from '../dev';

describe('mparticle conformance', () => {
  beforeEach(() => {
    jest.useRealTimers();
  });

  it('conforms', async () => {
    await conformance('destination', destinationMParticle, {
      profile: 'http',
      env: examples.env,
      examples: examples.step,
      schema: schemas.settings,
      settings: examples.minimal.settings,
      minimal: examples.minimal,
      root: path.join(__dirname, '..', '..'),
      pending: [
        { item: 1, example: 'commercePurchase' },
        { item: 1, example: 'customEvent' },
        { item: 1, example: 'identityAndAttributes' },
        { item: 1, example: 'screenView' },
      ],
    });
  });
});
