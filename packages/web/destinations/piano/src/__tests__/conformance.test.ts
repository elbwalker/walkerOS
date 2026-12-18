import path from 'path';
import { conformance, runExamples } from '@walkeros/collector/dev';
import { getEvent } from '@walkeros/core';
import { page } from '@walkeros/web-core/dev';
import destinationPiano from '..';
import { examples, schemas } from '../dev';

describe('piano conformance', () => {
  beforeEach(() => {
    jest.useRealTimers();
  });

  it('conforms', async () => {
    await conformance('destination', destinationPiano, {
      profile: 'vendor-global',
      page,
      examples: examples.step,
      schema: schemas.settings,
      settings: examples.minimal.settings,
      minimal: examples.minimal,
      env: { push: examples.env.push, simulation: examples.env.simulation },
      root: path.join(__dirname, '..', '..'),
      pending: [{ item: 1, example: 'init' }],
    });
  });

  it('the quick start sends a page view as page.display with the page name', async () => {
    await runExamples(
      'destination',
      destinationPiano,
      {
        quickStart: {
          in: getEvent('page view'),
          out: [
            [
              'window.pa.sendEvent',
              'page.display',
              { page: 'walkerOS documentation' },
              {},
            ],
          ],
        },
      },
      {
        settings: examples.minimal.settings,
        config: examples.minimal.config,
        env: { push: examples.env.push, simulation: examples.env.simulation },
        page,
      },
    );
  });
});
