import type { Destination } from './types';
import { getConfig } from './config';
import { push } from './push';

// Types
export * as DestinationSnapchat from './types';

export const destinationSnapchat: Destination = {
  type: 'snapchat',

  config: {},

  async init({ config: partialConfig, logger }) {
    const config = getConfig(partialConfig);
    // testMode of snapchat/vendor.server.json: events/validate verifies events
    // "without sending actual production events".
    if (config.settings.testMode)
      logger.warn(
        'Snapchat testMode is on: Snap validates these events and records none',
      );
    return config;
  },

  async push(event, context) {
    return await push(event, context);
  },
};

export default destinationSnapchat;
