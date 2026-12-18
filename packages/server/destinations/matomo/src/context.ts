import type {
  Collector,
  Mapping as WalkerOSMapping,
  WalkerOS,
} from '@walkeros/core';
import type { Hit, Input, Settings, Target } from './types';
import { createMappingRoot, getMappingValue } from '@walkeros/core';
import { getHashServer } from '@walkeros/server-core';
import { normalizeUrl } from './config';
import { asText, toPositiveInteger } from './items';

/**
 * Defaults of the context settings. ip, userAgent and userId have none: an
 * analytics destination sends the visitor's IP, user agent and user ID only
 * where the operator maps them.
 */
export const DEFAULT_INPUTS: {
  language: WalkerOSMapping.Value;
  pageUrl: WalkerOSMapping.Value;
  referrer: WalkerOSMapping.Value;
  visitorId: WalkerOSMapping.Value;
  screenSize: WalkerOSMapping.Value;
  timestamp: WalkerOSMapping.Value;
} = {
  language: ['ingest.language', 'event.user.language'],
  pageUrl: 'event.source.url',
  referrer: 'event.source.referrer',
  visitorId: 'event.user.device',
  screenSize: 'event.user.screenSize',
  timestamp: 'event.timestamp',
};

type InputName = keyof typeof DEFAULT_INPUTS;

const SCREEN_SIZE = /^\d+x\d+$/;

/** A 16 lowercase hex id passes through; anything else is hashed, so walkerOS device ids always hash. */
export async function toVisitorId(value: string): Promise<string> {
  return /^[0-9a-f]{16}$/.test(value) ? value : getHashServer(value, 16);
}

/** The first 6 hex characters of a trace-like value, else a 6 hex hash. */
export async function toPageViewId(value: string): Promise<string> {
  return /^[0-9a-f]{6}/i.test(value)
    ? value.slice(0, 6).toLowerCase()
    : getHashServer(value, 6);
}

/**
 * The pageViewId default: a web event's own trace. An event without a payload
 * trace carries the server collector's run trace, constant for the process,
 * and GA4-decoded hits set platform from the hit, so both checks are needed.
 */
export function guardedTrace(
  event: WalkerOS.Event,
  collector: Collector.Instance,
): string | undefined {
  const { platform, trace } = event.source;
  return platform === 'web' && trace && trace !== collector.trace
    ? trace
    : undefined;
}

/**
 * Context parameters in the fixed order url, urlref, res, lang, ua, bots,
 * cip, cid, uid, pv_id, cdt, each setting read once. A screen size that is
 * not WxH is not sent and named in `dropped`; an object, a list or a
 * timestamp that is no number goes as text, named in `warned`. Without a ua
 * the hit carries bots=1, since Matomo would read the collector's own agent
 * and exclude the hit as a bot. `split`: no visitor id, no uid and not both
 * cip and ua resolved, so the event's id hash is the cid and Matomo counts
 * the hit as a visitor of its own instead of merging it into another's.
 */
export async function resolveContext(input: {
  settings: Settings;
  event: WalkerOS.Event;
  ingest: Record<string, unknown> | undefined;
  collector: Collector.Instance;
}): Promise<{ hit: Hit; dropped: string[]; warned: string[]; split: boolean }> {
  const { settings, event, ingest, collector } = input;
  const root = createMappingRoot(ingest, event);

  const read = async (value: Input | undefined): Promise<unknown> =>
    value === undefined || value === false
      ? undefined
      : getMappingValue(root, value, { collector, event });
  const setting = (name: InputName): Input =>
    settings[name] ?? DEFAULT_INPUTS[name];

  const hit: Hit = [];
  const dropped: string[] = [];
  const warned: string[] = [];
  const add = (param: string, value: string | undefined) => {
    if (value !== undefined) hit.push([param, value]);
  };
  const text = async (name: string, value: Input | undefined) => {
    const sent = asText(await read(value));
    if (sent?.json) warned.push(name);
    return sent?.text;
  };

  add('url', await text('pageUrl', setting('pageUrl')));
  add('urlref', await text('referrer', setting('referrer')));

  const screenSize = asText(await read(setting('screenSize')))?.text;
  if (screenSize !== undefined && !SCREEN_SIZE.test(screenSize))
    dropped.push('screenSize (not WxH)');
  else add('res', screenSize);

  add('lang', await text('language', setting('language')));

  const ua = await text('userAgent', settings.userAgent);
  add('ua', ua);
  if (ua === undefined) add('bots', '1');

  const cip = await text('ip', settings.ip);
  add('cip', cip);

  const visitorId = await text('visitorId', setting('visitorId'));
  const uid = await text('userId', settings.userId);
  const split =
    visitorId === undefined &&
    setting('visitorId') !== false &&
    uid === undefined &&
    (cip === undefined || ua === undefined);
  const cid = split ? event.id : visitorId;
  if (cid !== undefined) add('cid', await toVisitorId(cid));
  add('uid', uid);

  const pageViewId =
    settings.pageViewId === undefined
      ? guardedTrace(event, collector)
      : await text('pageViewId', settings.pageViewId);
  if (pageViewId !== undefined) add('pv_id', await toPageViewId(pageViewId));

  const timestamp = await read(setting('timestamp'));
  if (typeof timestamp === 'number' && Number.isFinite(timestamp))
    add('cdt', String(Math.round(timestamp / 1000)));
  else {
    const sent = asText(timestamp);
    if (sent) warned.push('timestamp');
    add('cdt', sent?.text);
  }

  return { hit, dropped, warned, split };
}

/** The urls entry of a resolved key; a key urls only inherits is none. */
function urlOfKey(
  key: unknown,
  urls: Record<string, string> = {},
): string | undefined {
  return (typeof key === 'string' || typeof key === 'number') &&
    Object.prototype.hasOwnProperty.call(urls, key)
    ? urls[key]
    : undefined;
}

/**
 * The event's site ID and tracker endpoint. A string (or a number for
 * siteId) is the value itself; a value config resolves per event against
 * `{ ingest, event }`, so one step can serve several sites. A url value
 * config only picks a key of `urls`, so event data never chooses the host
 * that receives the hits and the token.
 */
export async function resolveTarget(
  settings: Settings,
  event: WalkerOS.Event,
  ingest: Record<string, unknown> | undefined,
  collector: Collector.Instance,
): Promise<{ endpoint: string; siteId: string } | { invalid: string }> {
  const root = createMappingRoot(ingest, event);
  const resolve = async (target: Target | number) =>
    typeof target === 'string' || typeof target === 'number'
      ? target
      : getMappingValue(root, target, { collector, event });

  const siteId = toPositiveInteger(await resolve(settings.siteId));
  if (siteId === undefined) return { invalid: 'siteId resolved to no site id' };

  const url =
    typeof settings.url === 'string'
      ? settings.url
      : urlOfKey(await resolve(settings.url), settings.urls);
  if (url === undefined)
    return { invalid: 'url resolved to no key of settings.urls' };

  return { endpoint: `${normalizeUrl(url)}matomo.php`, siteId };
}
