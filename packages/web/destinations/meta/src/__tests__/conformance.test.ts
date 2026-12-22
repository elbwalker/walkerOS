import type { Flow, StandardEventName } from '@walkeros/core';
import path from 'path';
import { startFlow } from '@walkeros/collector';
import { conformance, runExamples } from '@walkeros/collector/dev';
import { clone, createLogger, recordEnv } from '@walkeros/core';
import { applyExample, expectSimulationResolves } from '@walkeros/core/dev';
import { page } from '@walkeros/web-core/dev';
import type { Config } from '../types';
import { destinationMeta } from '..';
import { examples, schemas } from '../dev';

const CLAIMS: StandardEventName[] = [
  'page view',
  'product view',
  'product add',
  'order complete',
];

const settings = { pixelId: '1234567890' };
const env = { push: examples.env.push, simulation: examples.env.simulation };

const { init, initPrivacyOptions, ...events } = examples.step;

describe('meta conformance', () => {
  beforeEach(() => {
    jest.useRealTimers();
  });

  it('conforms', async () => {
    await conformance('destination', destinationMeta, {
      profile: 'vendor-global',
      page,
      examples: examples.step,
      schema: schemas.settings,
      settings,
      minimal: examples.minimal,
      env,
      root: path.join(__dirname, '..', '..'),
    });
  });

  it('maps the claimed standard events', async () => {
    await runExamples('destination', destinationMeta, events, {
      settings,
      env,
      page,
      claims: CLAIMS,
    });
  });

  // The runner keeps init calls out of every out, so the init examples run here.
  it.each<[string, Flow.StepExample, Config]>([
    ['init', init, { loadScript: true, settings }],
    [
      'initPrivacyOptions',
      initPrivacyOptions,
      {
        loadScript: true,
        settings: {
          ...settings,
          dataProcessingOptions: { options: ['LDU'], country: 1, state: 1000 },
          autoConfig: false,
        },
      },
    ],
  ])('runs the init example %s', async (_, example, config) => {
    const own = applyExample(example);
    expect({ ...own.config, settings: own.settings }).toEqual(config);

    const recorded = recordEnv(
      clone(examples.env.push),
      examples.env.simulation,
    );
    const { collector } = await startFlow();
    await destinationMeta.init?.({
      id: 'meta',
      config,
      env: recorded.env,
      logger: createLogger(),
      collector,
    });

    expect(recorded.calls.map(({ fn, args }) => [fn, ...args])).toEqual(
      example.out,
    );
  });

  it('declares simulation paths that resolve', () =>
    expectSimulationResolves(examples.env));
});
