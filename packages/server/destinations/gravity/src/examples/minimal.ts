import type { Flow } from '@walkeros/core';

/**
 * The settings Gravity needs to deliver: the API key, read from the
 * environment. The mapping sends orders as Purchase with their total,
 * currency and ID, and the walkerOS user id as external_id.
 */
export const minimal: Flow.MinimalExample = {
  settings: { apiKey: 's3cr3t' },
  secrets: { apiKey: 'GRAVITY_API_KEY' },
  config: {
    consent: { marketing: true },
    mapping: {
      order: {
        complete: {
          name: 'Purchase',
          data: {
            map: {
              value: 'data.total',
              currency: 'data.currency',
              order_id: 'data.id',
              external_id: 'user.id',
            },
          },
        },
      },
    },
  },
};
