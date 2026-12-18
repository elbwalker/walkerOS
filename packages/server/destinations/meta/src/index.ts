import type { Destination } from './types';
import { getConfig } from './config';
import { push } from './push';

// Types
export * as DestinationMeta from './types';

export const destinationMeta: Destination = {
  type: 'meta',

  config: {},

  async init({ config: partialConfig, logger }) {
    const config = getConfig(partialConfig);
    // testMode of meta/vendor.server.json: "Events sent with test_event_code
    // are not dropped. They flow into Events Manager"
    if (config.settings.test_event_code)
      logger.warn(
        'Meta test_event_code is set: Meta records these events and shows them under Test Events',
      );
    return config;
  },

  async push(event, context) {
    return await push(event, context);
  },
};

export default destinationMeta;
