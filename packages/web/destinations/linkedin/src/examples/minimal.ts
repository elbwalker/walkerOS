import type { Flow } from '@walkeros/core';

/**
 * The settings the Insight Tag needs to deliver: the Partner ID, with the
 * Insight Tag script loaded by the destination. LinkedIn takes no event
 * names, so the mapping sends the order as the conversion of its Campaign
 * Manager conversion id, with its value and currency.
 */
export const minimal: Flow.MinimalExample = {
  settings: { apiKey: '123456' },
  config: {
    loadScript: true,
    consent: { marketing: true },
    mapping: {
      order: {
        complete: {
          settings: {
            conversion: {
              map: {
                id: { value: 12345678 },
                value: 'data.value',
                currency: 'data.currency',
              },
            },
          },
        },
      },
    },
  },
};
