import type { Flow } from '@walkeros/core';

/** The settings Clarity needs to deliver: the project ID. */
export const minimal: Flow.MinimalExample = {
  settings: { apiKey: 'YOUR_PROJECT_ID' },
  config: { consent: { analytics: true } },
};
