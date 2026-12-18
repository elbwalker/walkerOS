import type { Destination, Env } from './types';
import { getConfig } from './config';
import { push, pushBatch } from './push';

// Types
export * as DestinationPostHog from './types';

export const destinationPostHog: Destination = {
  type: 'posthog',

  // Batched by default, at the SDK's own former defaults (20 events, 10 s).
  config: { batch: { size: 20, wait: 10_000 } },

  async init({ config: partialConfig, env }) {
    return getConfig(partialConfig, env);
  },

  push,

  pushBatch,

  async destroy({ config }) {
    const client = config?.settings?.client;
    if (client) {
      await client.shutdown();
    }
  },
};

export default destinationPostHog;
