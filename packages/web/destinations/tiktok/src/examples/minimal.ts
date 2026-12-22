import type { Flow } from '@walkeros/core';

/** The settings the TikTok Pixel needs to deliver: the Pixel ID. */
export const minimal: Flow.MinimalExample = {
  settings: { apiKey: 'C4A1B2C3D4E5F6A7B8C9' },
  config: { consent: { marketing: true } },
};
