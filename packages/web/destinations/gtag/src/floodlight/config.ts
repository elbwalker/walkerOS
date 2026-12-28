import type { Env, FloodlightSettings } from '../types';
import { getEnv } from '@walkeros/web-core';
import { initializeGtag, loadGtag } from '../shared/gtag';

export function initFloodlight(
  settings: FloodlightSettings,
  loadScript: boolean | undefined,
  env: Env | undefined,
  gtagExternal = false,
  // The destination's timeout, the deadline of the injected script.
  timeout?: number,
): unknown[] {
  const { advertiserId, enhancedConversions } = settings;
  if (loadScript) loadGtag(advertiserId, undefined, timeout, env);

  const gtag = initializeGtag(getEnv<Env>(env).window);
  return [
    // See ga4/config.ts: only signal initialisation if walkerOS did it.
    ...(gtagExternal ? [] : [gtag?.('js', new Date())]),
    // An event without send_to goes to every id in the default group: with an
    // own group the page's own gtag events never reach Floodlight.
    gtag?.('config', advertiserId, {
      groups: 'floodlight',
      ...(enhancedConversions && { allow_enhanced_conversions: true }),
    }),
  ];
}
