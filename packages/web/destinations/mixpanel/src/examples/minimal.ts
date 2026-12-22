import type { Flow } from '@walkeros/core';

/** The settings Mixpanel needs to deliver: the project token. */
export const minimal: Flow.MinimalExample = {
  settings: { apiKey: 'a1b2c3d4e5f6789012345678abcdef12' },
  config: { consent: { analytics: true } },
};
