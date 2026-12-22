import type { Destination } from './types';
import { getConfig } from './config';
import { push } from './push';

// Types
export * as DestinationPinterest from './types';

export const destinationPinterest: Destination = {
  type: 'pinterest',

  config: {},

  async init({ config: partialConfig, logger }) {
    const config = getConfig(partialConfig);
    // testMode of pinterest/vendor.server.json: "The events will not be
    // recorded but the API will still return the same response messages."
    if (config.settings.test)
      logger.warn(
        'Pinterest test is on: Pinterest validates these events and records none',
      );
    return config;
  },

  async push(event, context) {
    return await push(event, context);
  },
};

export default destinationPinterest;
