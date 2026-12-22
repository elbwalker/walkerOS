import { isObject } from '@walkeros/core';
import { expectSimulationResolves } from '@walkeros/core/dev';
import { examples } from '../dev';

// Every example's out runs in the conformance test (the kit's item 1).
it('declares simulation paths that resolve', () =>
  expectSimulationResolves(examples.env));

// Event timestamps are epoch milliseconds: a seconds-sized value reads as 1970.
it('uses millisecond timestamps in every step example', () => {
  for (const example of Object.values(examples.step))
    if (isObject(example.in))
      expect(example.in.timestamp).toBeGreaterThan(1e12);
});
