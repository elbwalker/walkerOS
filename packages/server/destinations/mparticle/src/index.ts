import type { Destination } from './types';
import { getConfig } from './config';
import { push } from './push';

// Types
export * as DestinationMParticle from './types';

export const destinationMParticle: Destination = {
  type: 'mparticle',

  config: {},

  async init({ config: partialConfig, logger }) {
    const config = getConfig(partialConfig);
    // testMode of mparticle/vendor.server.json: development data is kept,
    // with "a PROD or DEV icon next to the MPID"
    if (config.settings.environment === 'development')
      logger.warn(
        'mParticle environment is development: mParticle records these events as development data',
      );
    return config;
  },

  async push(event, context) {
    return await push(event, context);
  },
};

export default destinationMParticle;
