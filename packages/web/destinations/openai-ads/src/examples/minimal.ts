import type { Flow } from '@walkeros/core';

/** The settings OpenAI Ads needs to deliver: the Pixel ID, with OpenAI's script loaded by the destination once marketing consent is granted. */
export const minimal: Flow.MinimalExample = {
  settings: { pixelId: 'px_abc123' },
  config: { loadScript: true, consent: { marketing: true } },
};
