import type { Flow } from '@walkeros/core';

/**
 * The settings Snowplow needs to deliver: the collector URL and the event
 * sent as a page view, with the Snowplow script loaded by the destination.
 * Any other event needs a mapping rule.
 */
export const minimal: Flow.MinimalExample = {
  settings: {
    collectorUrl: 'https://collector.example.com',
    pageViewEvent: 'page view',
  },
  config: { loadScript: true, consent: { analytics: true } },
};
