import type { Flow } from '@walkeros/core';

/**
 * The setting the Data Manager API needs to deliver: one destination
 * account with its conversion action. Authentication comes from the
 * environment's Google credentials. Google Ads needs a transaction ID, so the
 * mapping sends orders with the order ID as transactionId and skips the rest.
 */
export const minimal: Flow.MinimalExample = {
  settings: {
    destinations: [
      {
        operatingAccount: {
          accountId: '1234567890',
          accountType: 'GOOGLE_ADS',
        },
        productDestinationId: '987654321',
      },
    ],
  },
  config: {
    consent: { marketing: true },
    mapping: {
      '*': { '*': { ignore: true } },
      order: { complete: { data: { map: { transactionId: 'data.id' } } } },
    },
  },
};
