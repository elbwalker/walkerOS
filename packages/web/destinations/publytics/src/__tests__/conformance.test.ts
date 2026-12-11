import path from 'path';
import { conformance, runExamples } from '@walkeros/collector/dev';
import { page } from '@walkeros/web-core/dev';
import { destinationPublytics } from '..';
import { examples, schemas } from '../dev';

const env = { push: examples.env.push, simulation: examples.env.simulation };

// The push examples; the init example runs in stepExamples.test.ts.
const { init: _init, ...events } = examples.step;

describe('publytics conformance', () => {
  beforeEach(() => {
    jest.useRealTimers();
  });

  it('conforms', async () => {
    await conformance('destination', destinationPublytics, {
      profile: 'vendor-global',
      page,
      examples: examples.step,
      schema: schemas.settings,
      settings: examples.minimal.settings,
      minimal: examples.minimal,
      env,
      root: path.join(__dirname, '..', '..'),
      pending: [{ item: 1, example: 'init' }],
    });
  });

  it('records the calls each example names', async () => {
    await runExamples('destination', destinationPublytics, events, {
      settings: examples.minimal.settings,
      // Without the minimal example's consent gate: the example events carry no
      // analytics consent; conformance above runs minimal with its gate granted
      config: { loadScript: true },
      env,
      page,
    });
  });
});
