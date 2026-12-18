import type { WalkerOS } from '@walkeros/core';
import type { Config, Destination, Env, Settings } from './types';
import {
  isObject,
  isString,
  mappedData,
  reportCause,
  StepError,
  stepCall,
  stepId,
} from '@walkeros/core';
import { getEnv, loadVendor } from '@walkeros/web-core';

// Types
export * as DestinationPlausible from './types';

// The manual build that puts a call's revenue into its request
const SCRIPT_SRC = 'https://plausible.io/js/script.manual.revenue.js';

// The options the script reads from a call; any other key is dropped
const OPTIONS = [
  'u',
  'url',
  'meta',
  'props',
  'interactive',
  'callback',
  'revenue',
];

export const destinationPlausible: Destination = {
  type: 'plausible',

  config: {},

  init({ config, env, logger }) {
    const { window } = getEnv<Env>(env);
    const settings = config.settings || {};

    // The script attributes every event to its data-domain
    if (config.loadScript && !settings.domain)
      throw new StepError('Plausible with loadScript needs settings domain', {
        code: 'config',
      });

    // Both are attributes of the script tag
    const tagOnly: Array<keyof Settings> = ['domain', 'api'];
    if (!config.loadScript)
      for (const key of tagOnly)
        if (settings[key] !== undefined)
          logger.warn(
            `Plausible settings.${key} has no effect without loadScript`,
          );

    vendor(config, env);

    window.plausible =
      window.plausible ||
      function () {
        (window.plausible!.q = window.plausible!.q || []).push(arguments);
      };

    return config;
  },

  async push(event, context) {
    const { config, rule, env, collector, logger, id } = context;
    vendor(config, env).check();

    const { window } = getEnv<Env>(env);
    const { plausible } = window;
    if (!plausible)
      throw new StepError('Plausible not ready: window.plausible is missing', {
        code: 'vendor-not-ready',
      });

    // A silent rule sends no Plausible event
    if (!rule?.silent) {
      const params = mappedData(context, { object: true }).data ?? {};
      const problems = optionProblems(params);
      if (problems.length)
        reportCause(
          collector,
          logger,
          { step: stepId('destination', id), code: 'mapping' },
          'Plausible will not keep some mapped values',
          { event: event.name, mappingKey: problems.join('; ') },
          'warn',
        );

      // The page the event was captured on, not the one a queued call runs on
      const { url } = event.source;
      const options = isString(url) ? { url, ...params } : params;
      await stepCall(
        () => plausible(`${event.name}`, options),
        'transport',
        'Plausible call failed',
      );
    }
  },
};

/** What Plausible drops of the mapped options, by its documented limits. */
function optionProblems(options: WalkerOS.AnyObject): string[] {
  const problems = Object.keys(options)
    .filter((key) => !OPTIONS.includes(key))
    .map((key) => `${key}: not read by the script`);
  const { props } = options;
  if (!isObject(props)) return problems;

  const names = Object.keys(props);
  if (names.length > 30)
    problems.push(`props: ${names.length} keys, Plausible keeps 30`);
  if (names.some((name) => name.length > 300))
    problems.push('props: a name over 300 characters');
  for (const [name, value] of Object.entries(props)) {
    if (!['string', 'number', 'boolean'].includes(typeof value))
      problems.push(`props.${name}: not a scalar`);
    else if (isString(value) && value.length > 2000)
      problems.push(`props.${name}: value over 2000 characters`);
  }
  return problems;
}

/**
 * The script `loadVendor` injects with `loadScript`. plausible replays its own
 * queue, so it is called synchronously and only a failed script is reported.
 */
function vendor(config: Config, env?: Env) {
  const { domain, api } = config.settings || {};
  return loadVendor(
    config.loadScript ? SCRIPT_SRC : undefined,
    () => getEnv<Env>(env).window.plausible,
    {
      timeout: config.timeout,
      attributes: {
        ...(domain ? { 'data-domain': domain } : {}),
        ...(api ? { 'data-api': api } : {}),
      },
      document: getEnv<Env>(env).document,
    },
  );
}

export default destinationPlausible;
