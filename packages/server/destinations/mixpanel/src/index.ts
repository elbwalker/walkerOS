import type { Destination } from './types';
import { getConfig } from './config';
import { push } from './push';

// Types
export * as DestinationMixpanel from './types';

export const destinationMixpanel: Destination = {
  type: 'mixpanel',

  config: {},

  async init({ config: partialConfig, env, logger }) {
    const config = getConfig(partialConfig, env, logger);
    // testMode of mixpanel/vendor.server.json: no test parameter on /track,
    // and a separate project "ensures that your testing data does not
    // contaminate your production environment."
    if (config.settings.test)
      logger.warn(
        'Mixpanel test is on: Mixpanel records these events in the project like any other',
      );
    return config;
  },

  async push(event, context) {
    return await push(event, context);
  },

  destroy({ config }) {
    // SDK fires immediately — no flush/close needed.
    // Just clear the client reference.
    if (config?.settings) {
      config.settings.client = undefined;
    }
  },
};

export default destinationMixpanel;
