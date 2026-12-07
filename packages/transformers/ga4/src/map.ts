import type { Mapping, WalkerOS } from '@walkeros/core';
import { getByPath, deleteByPath, isObject } from '@walkeros/core';
import type {
  GA4Event,
  GA4Hit,
  GA4HitParams,
  GA4Item,
  GA4Mapping,
} from './types';
import { parseConsent } from './parse';
import { getEventId } from './id';

/**
 * Lookup root for mapping path resolution. Mapping rules reference keys via
 * dotted paths: `hit.dl`, `params.ep.transaction_id`, `params.epn.value`, `items`.
 *
 * `en` exposes the GA4 event name (used by the `*` fallback so unknown events
 * can carry their original name through). `firstItem` exposes `items[0]` so
 * product and promotion mappings can resolve `firstItem.promotionId` etc.
 * without needing array-index syntax in `getByPath`. `url` exposes the parts
 * of `dl` for the page view, since the evaluator has no functions.
 *
 * Typed as `Record<string, unknown> & { ... }` so `getByPath` (which accepts
 * unknown) is happy without any narrowing cast on the call site.
 */
type LookupRoot = Record<string, unknown> & {
  hit: GA4HitParams;
  params: GA4Event['params'];
  items: GA4Event['items'];
  en: string;
  firstItem?: GA4Item;
  url?: UrlParts;
};

/** The parts of `dl`, named as a walkerOS page view names them. */
interface UrlParts {
  path: string;
  domain: string;
  search?: string;
  hash?: string;
}

function getUrlParts(dl?: string): UrlParts | undefined {
  if (!dl) return undefined;
  try {
    const { pathname, hostname, search, hash } = new URL(dl);
    return {
      path: pathname,
      domain: hostname,
      ...(search ? { search } : {}),
      ...(hash ? { hash } : {}),
    };
  } catch {
    // A relative or broken dl has no parts; source.url still carries it.
    return undefined;
  }
}

/**
 * Convert a parsed GA4 hit into zero or more walkerOS events.
 * One GA4 hit may carry several events (POST batch); each is mapped
 * independently with hit-level metadata merged in.
 */
export function mapHitToEvents(
  hit: GA4Hit,
  mapping: GA4Mapping,
): WalkerOS.DeepPartialEvent[] {
  const out: WalkerOS.DeepPartialEvent[] = [];
  hit.events.forEach((event, index) => {
    const mapped = mapOneEvent(hit.hit, event, index, mapping);
    if (mapped) out.push(mapped);
  });
  return out;
}

function mapOneEvent(
  hitParams: GA4HitParams,
  event: GA4Event,
  index: number,
  mapping: GA4Mapping,
): WalkerOS.DeepPartialEvent | null {
  const ruleEntry = mapping[event.en] ?? mapping['*'];
  if (!ruleEntry) return null;
  // For v1, only single-rule entries are supported (no array fan-out).
  const rule: Mapping.Rule = Array.isArray(ruleEntry)
    ? ruleEntry[0]
    : ruleEntry;
  if (!rule || rule.ignore) return null;

  const lookup: LookupRoot = {
    hit: hitParams,
    params: event.params,
    items: event.items,
    en: event.en,
    ...(event.items.length > 0 ? { firstItem: event.items[0] } : {}),
  };
  const url = getUrlParts(hitParams.dl);
  if (url) lookup.url = url;

  const evaluated: WalkerOS.DeepPartialEvent = {};

  if (rule.name) {
    const [entity, ...rest] = rule.name.split(' ');
    evaluated.name = rule.name;
    evaluated.entity = entity;
    evaluated.action = rest.join(' ');
  }

  if (rule.data !== undefined) {
    let data = evalValue(rule.data, lookup);
    if (rule.remove && isObject(data)) {
      for (const path of rule.remove) data = deleteByPath(data, path);
    }
    if (data !== undefined) {
      evaluated.data = data as WalkerOS.Properties;
    }
  }

  // Hit-level merge: user / source. Browser language (ul) and screen
  // resolution (sr) describe the visitor, so they go to user; globals stays
  // free for site-level facts such as the site's own language.
  evaluated.user = {
    ...(hitParams.uid !== undefined ? { id: hitParams.uid } : {}),
    ...(hitParams.cid !== undefined ? { device: hitParams.cid } : {}),
    ...(hitParams.sid !== undefined ? { session: hitParams.sid } : {}),
    ...(hitParams.ul !== undefined ? { language: hitParams.ul } : {}),
    ...(hitParams.sr !== undefined ? { screenSize: hitParams.sr } : {}),
  };
  // source.type marks the GA4 decoder; url and referrer carry the page
  // context (dl, dr) as sent; the raw page load id (_p) and hit sequence (_s)
  // stay available for analysts next to the derived event id.
  evaluated.source = {
    type: 'ga4',
    ...(hitParams.dl !== undefined ? { url: hitParams.dl } : {}),
    ...(hitParams.dr !== undefined ? { referrer: hitParams.dr } : {}),
    ...(hitParams.p !== undefined ? { platform: hitParams.p } : {}),
    ...(hitParams._p !== undefined ? { pageLoadId: hitParams._p } : {}),
    ...(hitParams._s !== undefined ? { hitSequence: hitParams._s } : {}),
  };

  // Consent from gcs string, id derived from the hit (see getEventId),
  // timestamp is the receive time (sid is the session start, not the event
  // time), timing from event._et (ms; 0 if absent), trigger hard-coded to
  // "ga4" for v1.
  evaluated.consent = parseConsent(hitParams);
  evaluated.id = getEventId(hitParams, index);
  evaluated.timestamp = Date.now();
  evaluated.timing = event.params._et ?? 0;
  evaluated.trigger = 'ga4';

  if (event.items.length > 0) {
    evaluated.nested = itemsToNested(event.items);
  }

  return evaluated;
}

/**
 * GA4 items → walkerOS nested product entities.
 * Field naming: the camelCase GA4Item keys as they are, except `listName`
 * (→ `list`), the 0-based GA4 index `listPosition` (→ 1-based `position`)
 * and `category2` to `category5` (→ the `categories` array, top-down, with
 * `category` kept as well). Custom k<N>/v<N> pairs are spread as-is.
 *
 * Returns `WalkerOS.Entities` (i.e. `Array<WalkerOS.Entity>`). Note that the
 * canonical `WalkerOS.Entity` interface uses `entity: string` as the kind
 * discriminator (not `type`).
 */
function itemsToNested(items: GA4Item[]): WalkerOS.Entities {
  return items.map((item): WalkerOS.Entity => {
    const {
      custom: _custom,
      listName,
      listPosition,
      category2,
      category3,
      category4,
      category5,
      ...rest
    } = item;
    const data: WalkerOS.Properties = { ...rest };
    if (listName !== undefined) data.list = listName;
    if (listPosition !== undefined) data.position = listPosition + 1;
    const categories = [
      item.category,
      category2,
      category3,
      category4,
      category5,
    ].filter((category): category is string => category !== undefined);
    if (categories.length > 0) data.categories = categories;
    for (const [k, v] of Object.entries(item.custom)) data[k] = v;
    return { entity: 'product', data, nested: [], context: {} };
  });
}

/**
 * Minimal mapping evaluator. v1 supports:
 *   - string → path lookup via getByPath
 *   - Array<Value> → fallback chain: first non-undefined wins
 *   - { value: X } → literal
 *   - { key: 'path' } → path lookup
 *   - { map: {...} } → recursive object build
 *
 * Deferred to v2: condition, loop, fn, validate, set, consent, $code.
 */
function evalValue(
  value: Mapping.Value | Mapping.Values,
  root: LookupRoot,
): unknown {
  if (Array.isArray(value)) {
    for (const v of value) {
      const resolved = evalValue(v, root);
      if (resolved !== undefined && resolved !== null) return resolved;
    }
    return undefined;
  }
  if (typeof value === 'string') {
    return getByPath(root, value);
  }
  if (typeof value === 'object' && value !== null) {
    if ('value' in value && value.value !== undefined) return value.value;
    if ('key' in value && typeof value.key === 'string') {
      return getByPath(root, value.key);
    }
    if ('map' in value && value.map) {
      const out: Record<string, unknown> = {};
      for (const [k, v] of Object.entries(value.map)) {
        const resolved = evalValue(v, root);
        if (resolved !== undefined) out[k] = resolved;
      }
      return out;
    }
  }
  return undefined;
}
