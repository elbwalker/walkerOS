import path from 'path';
import { conformance } from '@walkeros/collector/dev';
import { destinationAPI } from '..';
import { examples, schemas } from '../dev';

describe('api conformance', () => {
  beforeEach(() => {
    jest.useRealTimers();
  });

  it('conforms', async () => {
    await conformance('destination', destinationAPI, {
      profile: 'http',
      env: examples.env,
      examples: examples.step,
      schema: schemas.settings,
      settings: examples.minimal.settings,
      minimal: examples.minimal,
      root: path.join(__dirname, '..', '..'),
      pending: [{ item: 1, example: 'customHeaders' }],
    });
  });
});
