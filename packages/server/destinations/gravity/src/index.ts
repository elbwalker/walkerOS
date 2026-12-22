import type { Destination } from './types';
import { getConfig } from './config';
import { push } from './push';

// Types
export * as DestinationGravity from './types';

export const destinationGravity: Destination = {
  type: 'gravity',

  config: {},

  async init({ config: partialConfig, logger }) {
    const config = getConfig(partialConfig);
    // testMode of gravity/vendor.server.json: "Gravity validates the events
    // but does not store them."
    if (config.settings.test_event_code)
      logger.warn(
        'Gravity test_event_code is set: Gravity validates these events and stores none',
      );
    return config;
  },

  async push(event, context) {
    return await push(event, context);
  },
};

export default destinationGravity;
