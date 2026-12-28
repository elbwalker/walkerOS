import type { Flow } from '@walkeros/core';

/** The settings Microsoft Ads needs to deliver: the UET tag ID, with Microsoft's script loaded by the destination once marketing consent is granted. */
export const minimal: Flow.MinimalExample = {
  settings: { tagId: '12345678' },
  config: { loadScript: true, consent: { marketing: true } },
};
