import type { Flow } from '@walkeros/core';

/**
 * The settings Amplitude needs to deliver: the project API key. Every event
 * sets the device from walkerOS, so a visitor keeps one Amplitude id across
 * page loads without Amplitude's own storage.
 */
export const minimal: Flow.MinimalExample = {
  settings: { apiKey: 'a1b2c3d4e5f6789012345678abcdef12' },
  config: {
    consent: { analytics: true },
    mapping: {
      '*': {
        '*': { settings: { identify: { map: { device: 'user.device' } } } },
      },
    },
  },
};
