import type { Flow } from '@walkeros/core';

/**
 * The Pixel ID, with X's script loaded by the destination once marketing
 * consent is granted, and one conversion: X takes no event names, so a rule
 * gives the order its Event ID, and the order id by which X counts it once.
 */
export const minimal: Flow.MinimalExample = {
  settings: { pixelId: 'o8z6j' },
  config: {
    loadScript: true,
    consent: { marketing: true },
    mapping: {
      order: {
        complete: {
          settings: {
            eventId: { value: 'tw-o8z6j-o8z21' },
            value: 'data.value',
            currency: 'data.currency',
          },
          data: { map: { conversion_id: 'data.id' } },
        },
      },
    },
  },
};
