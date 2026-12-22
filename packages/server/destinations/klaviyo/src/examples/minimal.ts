import type { Flow } from '@walkeros/core';

/**
 * The setting Klaviyo needs to deliver: the private API key, read from the
 * environment. An event can add a person who then receives messages, so it is
 * sent once marketing consent is granted.
 */
export const minimal: Flow.MinimalExample = {
  settings: { apiKey: 'pk_test_key' },
  secrets: { apiKey: 'KLAVIYO_API_KEY' },
  config: { consent: { marketing: true } },
};
