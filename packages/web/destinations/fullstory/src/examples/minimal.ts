import type { Flow } from '@walkeros/core';

/** The settings FullStory needs to deliver: the organization ID. */
export const minimal: Flow.MinimalExample = {
  settings: { orgId: 'o-XXXXXX-na1' },
  config: { consent: { analytics: true } },
};
