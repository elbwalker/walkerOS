import type { DestinationWeb } from '@walkeros/web-core';
import type { TTQStub } from './types';
import { getEnv, VENDOR_SCRIPT_MARKER } from '@walkeros/web-core';

/** The TikTok Pixel library, loaded through `loadVendor`. */
export const SCRIPT_SRC = 'https://analytics.tiktok.com/i18n/pixel/events.js';

/** The Pixel script for one pixel, as TikTok's base code loads it. */
export function scriptSrc(pixelId: string): string {
  return `${SCRIPT_SRC}?sdkid=${encodeURIComponent(pixelId)}&lib=ttq`;
}

const METHODS = [
  'page',
  'track',
  'identify',
  'instances',
  'debug',
  'on',
  'off',
  'once',
  'ready',
  'alias',
  'group',
  'enableCookie',
  'disableCookie',
  'holdConsent',
  'revokeConsent',
  'grantConsent',
];

// Marks the queue `setup()` installs, shared by every walkerOS bundle on the
// page: any other ttq is the page's.
const INSTALLED = Symbol.for('walkeros.tiktok.queue');

/**
 * Whether TikTok's base code on the page set up window.ttq: it names its
 * queue in `TiktokAnalyticsObject`, and no walkerOS `setup()` installed the
 * queue. Its own `ttq.load` inserts TikTok's loader for each pixel.
 */
export function hasPageBaseCode(env?: DestinationWeb.Env): boolean {
  const { window } = getEnv(env);
  const { ttq } = window;
  return (
    !!window.TiktokAnalyticsObject &&
    typeof ttq === 'object' &&
    ttq !== null &&
    !isOwnQueue(ttq)
  );
}

/** Whether `ttq` is the queue a walkerOS `setup()` installed, in any bundle. */
export function isOwnQueue(ttq: unknown): ttq is TTQStub {
  return (
    typeof ttq === 'object' &&
    ttq !== null &&
    Reflect.get(ttq, INSTALLED) === true
  );
}

/** The pixel ID a script loads, from the `sdkid` of its src. */
function sdkid(script: Element): string | null {
  const src = script.getAttribute('src') ?? '';
  return new URLSearchParams(src.slice(src.indexOf('?') + 1)).get('sdkid');
}

/**
 * Whether the page's own script (not one `loadVendor` inserted) loads
 * TikTok's Pixel for this pixel ID.
 */
export function hasLoader(
  env: DestinationWeb.Env | undefined,
  pixelId: string,
) {
  return Array.from(getEnv(env).document.querySelectorAll('script')).some(
    (script) =>
      script.getAttribute(VENDOR_SCRIPT_MARKER) === null &&
      sdkid(script) === pixelId,
  );
}

/**
 * The calls queued for one pixel. TikTok's base code, run on this queue
 * later, replaces `_i[id]` with a new array in its `load`: the setter carries
 * the calls queued so far into that array.
 */
function pixelQueue(ttq: TTQStub, pixelId: string): TTQStub['_i'][string] {
  let queue = ttq._i[pixelId];
  if (queue) return queue;
  queue = [];
  Object.defineProperty(ttq._i, pixelId, {
    configurable: true,
    enumerable: true,
    get: () => queue,
    set(next: typeof queue) {
      if (Array.isArray(next) && next !== queue) next.push(...queue);
      queue = next;
    },
  });
  return queue;
}

/**
 * Register a pixel on the queue as TikTok's base code's `load` does, without
 * its loader. Calls an instance queued before stay queued.
 */
export function register(
  ttq: TTQStub,
  pixelId: string,
  options?: Record<string, unknown>,
): void {
  pixelQueue(ttq, pixelId)._u = SCRIPT_SRC;
  ttq._t[pixelId] = Date.now();
  ttq._o[pixelId] = options ?? {};
}

/** One function per method, each pushing its call onto `queue`. */
function deferred(
  queue: unknown[],
): Record<string, (...args: unknown[]) => void> {
  return Object.fromEntries(
    METHODS.map((method) => [
      method,
      (...args: unknown[]) => {
        queue.push([method, ...args]);
      },
    ]),
  );
}

/**
 * Install TikTok's base code: `window.TiktokAnalyticsObject` names the
 * `window.ttq` queue, an array every call is pushed onto until the Pixel
 * script replays it; `ttq.load(id)` registers a pixel and, as TikTok's does,
 * inserts TikTok's loader for it unless a script loads it already;
 * `ttq.instance(id)` queues that pixel's own calls under `_i[id]`. The
 * destination registers its own pixel with `register` (its script is
 * `loadVendor`'s). Idempotent: does nothing if ttq already exists (TikTok's
 * base code on the page, a loaded Pixel, or a mock in tests).
 */
export function setup(env?: DestinationWeb.Env): void {
  const { window } = getEnv(env);
  if (window.ttq) return;

  const ttq: TTQStub = Object.assign([], {
    methods: [...METHODS],
    _i: {},
    _t: {},
    _o: {},
    load(pixelId: string, options?: Record<string, unknown>) {
      register(ttq, pixelId, options);
      const { document } = getEnv(env);
      const scripts = Array.from(document.querySelectorAll('script'));
      if (scripts.some((script) => sdkid(script) === pixelId)) return;
      const script = document.createElement('script');
      script.async = true;
      script.src = scriptSrc(pixelId);
      document.head.appendChild(script);
    },
    instance: (pixelId: string) => deferred(pixelQueue(ttq, pixelId)),
  });
  Object.assign(ttq, deferred(ttq));
  Object.defineProperty(ttq, INSTALLED, { value: true });

  window.TiktokAnalyticsObject = 'ttq';
  window.ttq = ttq;
}
