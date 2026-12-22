import path from 'path';
import { conformance, runExamples } from '@walkeros/collector/dev';
import { page } from '@walkeros/web-core/dev';
import { getEvent } from '@walkeros/core';
import { destinationPlausible } from '..';
import { examples, schemas } from '../dev';

const env = { push: examples.env.push, simulation: examples.env.simulation };

// The push examples; the init example runs in stepExamples.test.ts.
const { init: _init, ...events } = examples.step;

describe('plausible conformance', () => {
  beforeEach(() => {
    jest.useRealTimers();
  });

  it('conforms', async () => {
    await conformance('destination', destinationPlausible, {
      profile: 'vendor-global',
      page,
      examples: examples.step,
      schema: schemas.settings,
      settings: examples.minimal.settings,
      minimal: examples.minimal,
      env,
      root: path.join(__dirname, '..', '..'),
    });
  });

  it('records the calls each example names', async () => {
    await runExamples('destination', destinationPlausible, events, {
      settings: examples.minimal.settings,
      // Without the minimal example's consent gate: the example events carry no
      // analytics consent; conformance above runs minimal with its gate granted
      config: { loadScript: true },
      env,
      page,
    });
  });

  it('the quick start counts a page view as a pageview', async () => {
    await runExamples(
      'destination',
      destinationPlausible,
      {
        quickStart: {
          in: getEvent('page view', { consent: { analytics: true } }),
          out: [['window.plausible', 'pageview', {}]],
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
