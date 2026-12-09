import type { PageElb } from '../shared/controls';

/**
 * The managed walker.js the shop loads on `hostname`. On tagging.walkeros.io,
 * the stage app's Preview sandbox, it is the stage flow "Tagging demo", whose
 * loader trusts the stage app and takes its preview links. Everywhere else,
 * www.walkeros.io included, it is the walkerOS demo project's prod flow, whose
 * loader answers the prod app's Tag Mode and previews.
 */
export function walkerJsUrl(hostname: string): string {
  return hostname === 'tagging.walkeros.io'
    ? 'https://stage.cdn.walkeros.io/d/pl4y9p4n0dea/walker.js'
    : 'https://cdn.walkeros.io/d/p4btr05cj4si/walker.js';
}

export const WALKER_JS_URL = walkerJsUrl(
  typeof location === 'undefined' ? '' : location.hostname,
);

// Narrowed by `typeof`: on this page only the queue below or walker.js's
// push sits there. The global's own type (`Elb.Fn`) lacks the browser-only
// commands ViewSource sends, such as `walker init`.
const isPush = (value: unknown): value is PageElb =>
  typeof value === 'function';

/**
 * The static demo's elb stub: calls made before walker.js runs wait in
 * `window.elbLayer`, which the browser source replays when it starts and then
 * replaces `window.elb` with its own push. A queued call resolves `ok`, it is
 * queued, not delivered. Only installed when no walkerOS set `window.elb` yet.
 */
export function installElbQueue(win: Window): void {
  const existing: unknown = win.elb;
  if (isPush(existing)) return;
  const queue: PageElb = (...args) => {
    (win.elbLayer = win.elbLayer || []).push(args);
    return Promise.resolve({ ok: true });
  };
  win.elb = queue;
}

/** The page's elb right now: the queue until walker.js runs, then its push. */
export function currentElb(win: Window): PageElb | undefined {
  const elb: unknown = win.elb;
  return isPush(elb) ? elb : undefined;
}

/**
 * Appends walker.js once, async. Call it after the page's first render: the
 * run reads `data-elbuser`, the load triggers and the tagged elements from
 * the DOM. `onError` runs when the script does not load (offline, blocked,
 * CDN down), so the page can say that it sends no events.
 */
export function loadWalkerJs(doc: Document, onError: () => void): void {
  const existing = doc.querySelector(`script[src="${WALKER_JS_URL}"]`);
  if (existing) {
    existing.addEventListener('error', onError);
    return;
  }
  const script = doc.createElement('script');
  script.async = true;
  script.src = WALKER_JS_URL;
  script.addEventListener('error', onError);
  doc.head.appendChild(script);
}
