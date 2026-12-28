import type { Flow } from '@walkeros/core';

/**
 * The Hub ID, with HubSpot's tracking code loaded by the destination once
 * marketing consent is granted. It counts the page views; every other event
 * needs a rule, because HubSpot stores only the events its account defines.
 */
export const minimal: Flow.MinimalExample = {
  settings: { hubId: '12345678' },
  config: { loadScript: true, consent: { marketing: true } },
};
