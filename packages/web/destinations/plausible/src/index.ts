import type { Config, Destination, Env } from './types';
import { mappedData, StepError, stepCall } from '@walkeros/core';
import { getEnv, loadVendor } from '@walkeros/web-core';

// Types
export * as DestinationPlausible from './types';

const SCRIPT_SRC = 'https://plausible.io/js/script.manual.js';

export const destinationPlausible: Destination = {
  type: 'plausible',

  config: {},

  init({ config, env }) {
    const { window } = getEnv<Env>(env);
    const settings = config.settings || {};

    // The script attributes every event to its data-domain
    if (config.loadScript && !settings.domain)
      throw new StepError('Plausible with loadScript needs settings domain', {
        code: 'config',
      });

    vendor(config, settings.domain, env);

    window.plausible =
      window.plausible ||
      function () {
        (window.plausible!.q = window.plausible!.q || []).push(arguments);
      };

    return config;
  },

  async push(event, context) {
    const { config, rule, env } = context;
    vendor(config, config.settings?.domain, env).check();

    const { window } = getEnv<Env>(env);
    const { plausible } = window;
    if (!plausible)
      throw new StepError('Plausible not ready: window.plausible is missing', {
        code: 'vendor-not-ready',
      });

    // A silent rule sends no Plausible event
    if (!rule?.silent) {
      const params = mappedData(context, { object: true }).data ?? {};
      await stepCall(
        () => plausible(`${event.name}`, params),
        'transport',
        'Plausible call failed',
      );
    }
  },
};

/**
 * The script `loadVendor` injects with `loadScript`. plausible replays its own
 * queue, so it is called synchronously and only a failed script is reported.
 */
function vendor(
  config: { loadScript?: boolean; timeout?: number },
  domain: string | undefined,
  env?: Env,
) {
  return loadVendor(
    config.loadScript ? SCRIPT_SRC : undefined,
    () => getEnv<Env>(env).window.plausible,
    {
      timeout: config.timeout,
      attributes: domain ? { 'data-domain': domain } : undefined,
      document: getEnv<Env>(env).document,
    },
  );
}

export default destinationPlausible;
