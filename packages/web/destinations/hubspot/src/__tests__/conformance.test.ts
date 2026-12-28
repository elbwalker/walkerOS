import type { StandardEventName } from '@walkeros/core';
import path from 'path';
import { conformance, runExamples } from '@walkeros/collector/dev';
import { expectSimulationResolves } from '@walkeros/core/dev';
import { page } from '@walkeros/web-core/dev';
import { destinationHubspot } from '..';
import { examples, schemas } from '../dev';

const CLAIMS: StandardEventName[] = [
  'page view',
  'product view',
  'order complete',
  'form submit',
];

const { settings } = examples.minimal;
const env = { push: examples.env.push, simulation: examples.env.simulation };

// An event no rule maps is not claimed
const { unmappedEvent, ...claimed } = examples.step;

describe('hubspot conformance', () => {
  beforeEach(() => {
    jest.useRealTimers();
  });

  it('conforms', async () => {
    await conformance('destination', destinationHubspot, {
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
    await runExamples('destination', destinationHubspot, claimed, {
      settings,
      env,
      page,
      claims: CLAIMS,
    });
  });

  it('runs the other examples', async () => {
    await runExamples(
      'destination',
      destinationHubspot,
      { unmappedEvent },
      { settings, env, page },
    );
  });

  it('declares simulation paths that resolve', () =>
    expectSimulationResolves(examples.env));
});
