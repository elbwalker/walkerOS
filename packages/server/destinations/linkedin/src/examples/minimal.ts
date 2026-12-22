import type { Flow } from '@walkeros/core';

/**
 * The settings LinkedIn needs to deliver: the access token, read from the
 * environment, and the conversion rule ID. LinkedIn takes no event names, so
 * the mapping sends the order as the conversion, with its value and currency;
 * the email comes from the event's user.
 */
export const minimal: Flow.MinimalExample = {
  settings: { accessToken: 's3cr3t', conversionRuleId: '12345678' },
  secrets: { accessToken: 'LINKEDIN_ACCESS_TOKEN' },
  config: {
    consent: { marketing: true },
    mapping: {
      order: {
        complete: {
          settings: {
            conversion: {
              map: { value: 'data.value', currency: 'data.currency' },
            },
          },
        },
      },
    },
  },
};
