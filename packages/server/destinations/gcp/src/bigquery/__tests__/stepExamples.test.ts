import { expectSimulationResolves } from '@walkeros/core/dev';
import * as examples from '../examples';

// Every example's out runs in the conformance test (the kit's item 1).
it('declares simulation paths that resolve', () =>
  expectSimulationResolves(examples.env));
