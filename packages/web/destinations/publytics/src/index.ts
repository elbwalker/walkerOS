import type { Config, Destination, Env } from './types';
import { isObject, StepError, stepCall } from '@walkeros/core';
import { getEnv, loadVendor } from '@walkeros/web-core';

// Types
export * as DestinationPublytics from './types';

const SCRIPT_SRC = 'https://api.publytics.net/js/script.manual.min.js';

export const destinationPublytics: Destination = {
  type: 'publytics',

  config: {},

  init({ config, env }) {
    const { window } = getEnv<Env>(env);
    const settings = config.settings || {};

    // The script attributes every event to the site of its data-domain
    if (config.loadScript && !settings.domain)
      throw new StepError('Publytics with loadScript needs settings domain', {
        code: 'config',
      });

    vendor(config, settings.domain, env);

    window.publytics =
      window.publytics ||
      function () {
        (window.publytics!.q = window.publytics!.q || []).push(arguments);
      };

    return config;
  },

  async push(event, { config, rule, data, env }) {
    vendor(config, config.settings?.domain, env).check();

    const { window } = getEnv<Env>(env);
    const { publytics } = window;
    if (!publytics)
      throw new StepError('Publytics not ready: window.publytics is missing', {
        code: 'vendor-not-ready',
      });

    // A silent rule sends no Publytics event
    if (!rule?.silent) {
      // A rule name (already applied to event.name) passes through, and a
      // page view defaults to the pageview Publytics counts
      const name =
        !rule?.name && event.name === 'page view' ? 'pageview' : event.name;
      const params = isObject(data) ? data : {};
      await stepCall(
        () => publytics(name, params),
        'transport',
        'Publytics call failed',
      );
    }
  },
};

/**
 * The script `loadVendor` injects with `loadScript`. publytics replays its own
 * queue, so it is called synchronously and only a failed script is reported.
 */
function vendor(
  config: { loadScript?: boolean; timeout?: number },
  domain: string | undefined,
  env?: Env,
) {
  return loadVendor(
    config.loadScript ? SCRIPT_SRC : undefined,
    () => getEnv<Env>(env).window.publytics,
    {
      timeout: config.timeout,
      attributes: domain ? { 'data-domain': domain } : undefined,
      document: getEnv<Env>(env).document,
    },
  );
}

export default destinationPublytics;
