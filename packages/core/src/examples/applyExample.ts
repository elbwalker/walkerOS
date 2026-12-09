import type { Flow } from '../types/flow';
import { isObject } from '../is';

/**
 * The settings and config a step runs one example with: the run's own, with
 * the example's `settings` merged over them one level deep (each top-level
 * key replaces the run's) and each of the example's `config` keys replacing
 * the run's. An init example (no `in`, no `command`) runs on its own
 * settings alone, as it states them. The one definition every place that
 * runs an example uses. Neither the run's values nor the example are changed.
 */
export function applyExample(
  example: Flow.StepExample,
  settings?: unknown,
  config: Record<string, unknown> = {},
): { settings: unknown; config: Record<string, unknown> } {
  const own = example.settings;
  const ownConfig = example.config;
  if (ownConfig !== undefined && !isObject(ownConfig))
    throw new Error(
      `the example config is not an object: ${JSON.stringify(ownConfig)}`,
    );
  const init = example.in === undefined && !example.command;
  return {
    settings:
      own === undefined
        ? settings
        : !init && isObject(own) && isObject(settings)
          ? { ...settings, ...own }
          : own,
    config: { ...config, ...ownConfig },
  };
}
