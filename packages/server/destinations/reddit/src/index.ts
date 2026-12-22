import type { Destination } from './types';
import { getConfig } from './config';
import { push } from './push';

// Types
export * as DestinationReddit from './types';

export const destinationReddit: Destination = {
  type: 'reddit',

  config: {},

  async init({ config: partialConfig, logger }) {
    const config = getConfig(partialConfig);
    // testMode of reddit/vendor.server.json: "no data will be posted to the
    // account"; its answer reads "validated but not processed".
    if (config.settings.test_mode)
      logger.warn(
        'Reddit test_mode is on: Reddit validates these events and posts none to the account',
      );
    return config;
  },

  async push(event, context) {
    return await push(event, context);
  },
};

export default destinationReddit;
