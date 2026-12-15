import type { Destination } from './types';
import { getConfig } from './config';
import { push } from './push';

// Types
export * as DestinationGA4 from './types';

export const destinationGA4: Destination = {
  type: 'ga4',

  config: {},

  async init({ config: partialConfig, logger }) {
    const config = getConfig(partialConfig);
    if (config.settings.validateOnly)
      logger.warn('GA4 validateOnly is on: Google records nothing');
    return config;
  },

  async push(event, context) {
    return await push(event, context);
  },
};

export default destinationGA4;
