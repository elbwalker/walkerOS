import type { ShopifyPixel } from '../types';

/**
 * Puts on the page what the pixel snippet leaves there: Shopify's `init` and
 * the queue its subscriptions push to.
 */
export function installPixel(
  init?: unknown,
  events: unknown[] = [],
): ShopifyPixel {
  const pixel = { init, browser: {}, events };
  Object.assign(window, { shopifyPixel: pixel });
  return pixel;
}
