import path from 'path';
import { conformance } from '@walkeros/collector/dev';
import { page } from '@walkeros/web-core/dev';
import { destinationLinkedIn } from '..';
import { examples, schemas } from '../dev';

describe('linkedin conformance', () => {
  beforeEach(() => {
    jest.useRealTimers();
  });

  it('conforms', async () => {
    await conformance('destination', destinationLinkedIn, {
      profile: 'vendor-global',
      page,
      examples: examples.step,
      schema: schemas.settings,
      settings: examples.minimal.settings,
      minimal: examples.minimal,
      env: { push: examples.env.push, simulation: examples.env.simulation },
      root: path.join(__dirname, '..', '..'),
      pending: [
        { item: 1, example: 'demoRequestLead' },
        { item: 1, example: 'orderCompleteFullConversion' },
        { item: 1, example: 'pageViewConversion' },
        { item: 1, example: 'partialFieldsOmitted' },
        { item: 1, example: 'simpleConversionId' },
        { item: 12, example: '*' },
      ],
    });
  });
});
