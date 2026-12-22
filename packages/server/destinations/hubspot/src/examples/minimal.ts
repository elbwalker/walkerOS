import type { Flow } from '@walkeros/core';

/**
 * The settings HubSpot needs to deliver: the access token, read from the
 * environment, and the event name prefix. HubSpot stores only events defined
 * in the account first, so the mapping sends one event, the order complete as
 * `<eventNamePrefix>order_complete`, and ignores every other event.
 */
export const minimal: Flow.MinimalExample = {
  settings: {
    accessToken: 'pat-test-xxx',
    eventNamePrefix: 'YOUR_EVENT_NAME_PREFIX',
  },
  secrets: { accessToken: 'HUBSPOT_ACCESS_TOKEN' },
  config: {
    consent: { marketing: true },
    mapping: {
      '*': { '*': { ignore: true } },
      order: { complete: { settings: { eventName: 'order_complete' } } },
    },
  },
};
