import type { Mapping } from '@walkeros/core';
import { isObject } from '@walkeros/core';
import { z } from '@walkeros/core/dev';
import { examples, schemas } from '../dev';

function ruleSettings(rules: Mapping.Rules = {}): unknown[] {
  return Object.values(rules).flatMap((actions) =>
    Object.values(actions ?? {})
      .flat()
      .map((rule) => rule.settings),
  );
}

// Every rule's settings LinkedIn publishes: each step example's rule and the
// minimal example's config.mapping.
const published: Array<[string, unknown]> = [
  ...Object.entries(examples.step).map(
    ([name, { mapping }]): [string, unknown] => [
      `step ${name}`,
      isObject(mapping) ? mapping.settings : undefined,
    ],
  ),
  ...ruleSettings(examples.minimal.config?.mapping).map(
    (settings): [string, unknown] => ['minimal', settings],
  ),
].filter(([, settings]) => settings !== undefined);

describe('linkedin mapping schema', () => {
  it.each(published)(
    'the rule settings of %s pass the published mapping schema',
    (_, settings) => {
      expect(
        z.fromJSONSchema(schemas.mapping).safeParse(settings).error,
      ).toBeUndefined();
    },
  );
});
