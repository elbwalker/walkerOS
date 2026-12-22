import type { Flow } from '@walkeros/core';
import {
  exampleData,
  type ExampleCase,
  type PrebuiltBundle,
} from '../../helpers/simulate-examples.js';

const contract = [{ events: { order: { complete: { required: ['data'] } } } }];

const bundle: PrebuiltBundle = {
  flowName: 'default',
  path: '/bundle.mjs',
  data: {
    collector: { consentDenied: 'skip' },
    transformers: {
      validate: { config: { settings: { contract, mode: 'pass' } } },
    },
  },
};

const validateCase = (example: Flow.StepExample): ExampleCase => ({
  stepKind: 'transformer',
  stepName: 'validate',
  exampleName: 'strict',
  example,
});

describe('exampleData', () => {
  it("puts the example's own settings and config into the baked payload", () => {
    expect(
      exampleData(
        bundle,
        validateCase({
          in: { name: 'order complete' },
          settings: { mode: 'strict' },
          config: { next: 'audit' },
        }),
      ),
    ).toEqual({
      collector: { consentDenied: 'skip' },
      transformers: {
        validate: {
          config: { settings: { contract, mode: 'strict' }, next: 'audit' },
        },
      },
    });
  });

  it('refuses an example with own settings whose step config is not in the payload', () => {
    expect(() =>
      exampleData(
        { ...bundle, data: { transformers: { validate: {} } } },
        validateCase({ in: {}, settings: { mode: 'strict' } }),
      ),
    ).toThrow(
      'default.transformers.validate example "strict" has its own settings or config, and the step\'s config is not in the bundle\'s data payload',
    );
  });
});
