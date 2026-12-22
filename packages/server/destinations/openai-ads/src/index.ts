import type { Destination } from './types';
import { getConfig } from './config';
import { push } from './push';
import { rules } from './rules';

// Types
export * as DestinationOpenAIAds from './types';

export const destinationOpenAIAds: Destination = {
  type: 'openai-ads',

  config: { mapping: rules },

  async init({ config: partialConfig, logger }) {
    const config = getConfig(partialConfig);
    // testMode of openai-ads/vendor.server.json: "Validates events without
    // saving them"
    if (config.settings.validate_only === true)
      logger.warn(
        'OpenAI Ads validate_only is on: OpenAI validates these events and saves none',
      );
    return config;
  },

  async push(event, context) {
    return await push(event, context);
  },
};

export default destinationOpenAIAds;
