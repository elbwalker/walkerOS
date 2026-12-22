import type { Flow } from '@walkeros/core';

/**
 * The settings RudderStack needs to deliver: the write key, read from the
 * environment, and the workspace's own data plane URL, a placeholder to fill
 * from the top of the Connections page in the RudderStack dashboard.
 */
export const minimal: Flow.MinimalExample = {
  settings: {
    writeKey: 'test-write-key',
    dataPlaneUrl: 'https://your-data-plane.invalid',
  },
  secrets: { writeKey: 'RUDDERSTACK_WRITE_KEY' },
  config: { consent: { analytics: true } },
};
