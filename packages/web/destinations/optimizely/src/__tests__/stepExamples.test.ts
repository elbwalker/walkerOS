import { examples } from '../dev';
import { expectSimulationResolves } from '@walkeros/core/dev';

// Every example runs, with its out and outcome, in conformance.test.ts.
describe('optimizely destination -- step examples', () => {
  // StepExample renders the description, in, mapping and out, not the
  // settings an example merges in or the config.consent the runner sets for
  // a consent command, so a public example names them.
  it('public examples name the settings and consent they run with', () => {
    const unnamed = Object.entries(examples.step).flatMap(([name, example]) =>
      example.public === false
        ? []
        : [
            ...Object.keys(example.settings ?? {}).map(
              (key) => `settings.${key}`,
            ),
            ...(example.command === 'consent' ? ['config.consent'] : []),
          ]
            .filter((term) => !example.description?.includes(term))
            .map((term) => `${name}: ${term}`),
    );
    expect(unnamed).toEqual([]);
  });
});

it('declares simulation paths that resolve', () =>
  expectSimulationResolves(examples.env));
