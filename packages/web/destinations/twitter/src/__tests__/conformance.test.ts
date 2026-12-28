import type { StandardEventName } from '@walkeros/core';
import path from 'path';
import { conformance, runExamples } from '@walkeros/collector/dev';
import { expectSimulationResolves } from '@walkeros/core/dev';
import { page } from '@walkeros/web-core/dev';
import { destinationTwitter } from '..';
import { examples, schemas } from '../dev';

const CLAIMS: StandardEventName[] = [
  'page view',
  'order complete',
  'form submit',
];

const { settings } = examples.minimal;
const env = { push: examples.env.push, simulation: examples.env.simulation };

// The event a dataLayer push makes is no standard event, so nothing claims it
const { purchaseFromDataLayer, unmappedEvent, ...claimed } = examples.step;

describe('twitter conformance', () => {
  beforeEach(() => {
    jest.useRealTimers();
  });

  it('conforms', async () => {
    await conformance('destination', destinationTwitter, {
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

  it('runs the standard events and their outcome', async () => {
    await runExamples('destination', destinationTwitter, claimed, {
      settings,
      env,
      page,
      claims: CLAIMS,
    });
  });

  it('runs the other examples', async () => {
    await runExamples(
      'destination',
      destinationTwitter,
      { purchaseFromDataLayer, unmappedEvent },
      { settings, env, page },
    );
  });

  it('declares simulation paths that resolve', () =>
    expectSimulationResolves(examples.env));
});
