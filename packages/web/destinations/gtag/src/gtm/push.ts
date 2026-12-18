import type { WalkerOS, Logger } from '@walkeros/core';
import type { GTMSettings, GTMMapping, Env } from '../types';
import { isArray, isObject } from '@walkeros/core';
import { getEnv } from '@walkeros/web-core';
import { defaultDataLayer } from './config';

export function pushGTMEvent(
  event: WalkerOS.Event,
  settings: GTMSettings,
  mapping: GTMMapping = {},
  data: unknown,
  env?: Env,
  _logger?: Logger.Instance,
): unknown {
  const { window } = getEnv<Env>(env);
  const obj = { event: event.name }; // Use the name mapping by default

  const dataLayerName = settings.dataLayer || defaultDataLayer;
  const existing = window[dataLayerName];
  const dataLayerArray: unknown[] = isArray(existing) ? existing : [];
  window[dataLayerName] = dataLayerArray;

  const pushed = isObject(data) ? data : event;
  // GTM merges an object or array into the previous one's value, so a first
  // push clears each, as Google's ecommerce pattern does with ecommerce: null.
  const cleared = Object.entries(pushed)
    .filter(([, value]) => isObject(value) || isArray(value))
    .map(([key]) => [key, null]);
  if (cleared.length) dataLayerArray.push(Object.fromEntries(cleared));

  return dataLayerArray.push({ ...obj, ...pushed });
}
