import type { Destination } from './types';
import { getConfig } from './config';
import { push } from './push';

// Types
export * as DestinationTikTok from './types';

export const destinationTikTok: Destination = {
  type: 'tiktok',

  config: {},

  async init({ config: partialConfig, logger }) {
    const config = getConfig(partialConfig);
    // testMode of tiktok/vendor.server.json: "Make sure to remove
    // `test_event_code` before switching to 'Production' mode."
    if (config.settings.test_event_code)
      logger.warn(
        'TikTok test_event_code is set: TikTok shows these events under Test Events; remove it before going live',
      );
    return config;
  },

  async push(event, context) {
    return await push(event, context);
  },
};

export default destinationTikTok;
