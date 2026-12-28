import type { StandardEventName } from '@walkeros/core';
import path from 'path';
import { conformance, runExamples } from '@walkeros/collector/dev';
import { expectSimulationResolves } from '@walkeros/core/dev';
import { page } from '@walkeros/web-core/dev';
import { destinationBing } from '..';
import { examples, schemas } from '../dev';

const CLAIMS: StandardEventName[] = [
  'page view',
  'product view',
  'product add',
  'order complete',
  'form submit',
  'user signup',
];

const env = { push: examples.env.push, simulation: examples.env.simulation };
const { settings } = examples.minimal;

// The event a dataLayer push makes is no standard event, so nothing claims it
const { purchaseFromDataLayer, ...events } = examples.step;

describe('bing conformance', () => {
  beforeEach(() => {
    jest.useRealTimers();
  });

  it('conforms', async () => {
    await conformance('destination', destinationBing, {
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

  it('runs every example and its outcome', async () => {
    await runExamples('destination', destinationBing, events, {
      settings,
      env,
      page,
      claims: CLAIMS,
    });
  });

  it('runs the dataLayer example', async () => {
    await runExamples(
      'destination',
      destinationBing,
      { purchaseFromDataLayer },
      { settings, env, page },
    );
  });

  it('declares simulation paths that resolve', () =>
    expectSimulationResolves(examples.env));
});
