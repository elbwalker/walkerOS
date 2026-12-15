import path from 'path';
import { conformance, runExamples } from '@walkeros/collector/dev';
import { destinationGA4 } from '..';
import { examples, schemas } from '../dev';

describe('ga4 conformance', () => {
  beforeEach(() => {
    jest.useRealTimers();
  });

  it('conforms', async () => {
    await conformance('destination', destinationGA4, {
      profile: 'http',
      env: examples.env,
      examples: examples.step,
      schema: schemas.settings,
      settings: examples.minimal.settings,
      minimal: examples.minimal,
      root: path.join(__dirname, '..', '..'),
    });
  });

  it('reads a refusal of the validation server', async () => {
    // The answer comes from the fetch boundary, through the real sendServer.
    const { validationRefused } = examples.step;
    await runExamples(
      'destination',
      destinationGA4,
      { validationRefused },
      { settings: examples.minimal.settings },
    );
  });
});
