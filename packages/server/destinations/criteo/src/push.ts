import type {
  CriteoEmailHashes,
  CriteoEvent,
  CriteoIdentity,
  CriteoItem,
  CriteoRequestBody,
  Env,
  PushFn,
  Settings,
} from './types';
import type { Collector, Mapping as WalkerOSMapping } from '@walkeros/core';
import {
  createMappingRoot,
  getMappingValue,
  isObject,
  mappedData,
  isString,
  reportCause,
  StepError,
  stepId,
} from '@walkeros/core';
import {
  getHashServer,
  hashUserData,
  leftOutMessage,
  sendServer,
} from '@walkeros/server-core';
import { clear, normalizers, oneValue } from './hash';
import { DEFAULT_URL } from './config';

const INTEGRATION_VERSION = 'walkeros_criteo_1.0.0';

/**
 * Criteo Events API expects email in three hashed forms:
 * - md5: MD5 of lowercased/trimmed email
 * - sha256: SHA-256 of lowercased/trimmed email
 * - sha256_md5: SHA-256 of the MD5 hex string
 *
 * md5 and sha256_md5 are derived from the raw email, so an email listed in
 * doNotHash, a SHA-256 digest, only sets `sha256`.
 *
 * https://guides.criteotilt.com/events-api/
 */
async function emailHashes(
  sha256: string,
  email: string,
): Promise<CriteoEmailHashes> {
  const md5 = await getHashServer(normalizers.email(email), undefined, {
    algorithm: 'md5',
  });
  return { md5, sha256, sha256_md5: await getHashServer(md5) };
}

function toStringOrUndef(value: unknown): string | undefined {
  if (value === undefined || value === null) return undefined;
  if (typeof value === 'string') return value;
  if (typeof value === 'number' || typeof value === 'boolean')
    return String(value);
  return undefined;
}

function toNumberOrUndef(value: unknown): number | undefined {
  if (typeof value === 'number' && Number.isFinite(value)) return value;
  if (typeof value === 'string' && value !== '') {
    const n = Number(value);
    if (Number.isFinite(n)) return n;
  }
  return undefined;
}

function toIsoTimestamp(ts: unknown): string {
  if (typeof ts === 'number' && Number.isFinite(ts)) {
    return new Date(ts).toISOString();
  }
  if (typeof ts === 'string' && ts) return ts;
  return new Date().toISOString();
}

function toItems(raw: unknown): CriteoItem[] | undefined {
  if (!Array.isArray(raw)) return undefined;
  const items: CriteoItem[] = [];
  for (const entry of raw) {
    if (!isObject(entry)) continue;
    const id = toStringOrUndef(entry.id);
    if (!id) continue;
    const item: CriteoItem = { id };
    const price = toNumberOrUndef(entry.price);
    if (price !== undefined) item.price = price;
    const quantity = toNumberOrUndef(entry.quantity);
    if (quantity !== undefined) item.quantity = quantity;
    items.push(item);
  }
  return items.length ? items : undefined;
}

// A silent rule has no criteo call of its own: nothing to send.
export const push: PushFn = async function (event, context) {
  if (!context.rule?.silent) await send(event, context);
};

const send: PushFn = async function (
  event,
  { config, rule, data, ingest, env, logger, collector, id },
) {
  const {
    partnerId,
    callerId,
    siteType = 'd',
    country,
    language,
    url = DEFAULT_URL,
    user_data,
    doNotHash,
    ip,
    userAgent,
  } = config.settings ?? {};

  // init() validates these; a destination that skipped it is not ready.
  if (!partnerId || !callerId)
    throw new StepError('Config settings missing, init() not run', {
      code: 'not-ready',
    });

  const eventData =
    mappedData({ config, rule, data, collector, logger, id }, { object: true })
      .data ?? {};
  const userDataCustom = user_data
    ? await getMappingValue(event, { map: user_data }, { collector })
    : {};
  const resolvedUserData = isObject(userDataCustom) ? userDataCustom : {};

  // Build identity block
  const identity: CriteoIdentity = { mapping_key: callerId };

  const {
    userData: user,
    dropped,
    unknown,
  } = await hashUserData(
    resolvedUserData,
    normalizers,
    doNotHash,
    oneValue,
    clear,
  );
  const leftOut = leftOutMessage('Criteo', { unknown, dropped });
  if (leftOut)
    reportCause(
      collector,
      logger,
      { step: stepId('destination', id), code: 'not-sent' },
      leftOut,
      { event: event.name },
    );

  const mappedUserId = toStringOrUndef(user.mapped_user_id);
  if (mappedUserId) identity.mapped_user_id = mappedUserId;

  const sha256 = user.email;
  if (isString(sha256))
    identity.email = doNotHash?.includes('email')
      ? { sha256 }
      : await emailHashes(sha256, String(resolvedUserData.email));

  // Build event object
  const criteoEventName =
    (typeof rule?.name === 'string' && rule.name) || event.name;

  const criteoEvent: CriteoEvent = {
    event: criteoEventName,
    timestamp: toIsoTimestamp(event.timestamp),
  };

  const eventId = toStringOrUndef(eventData.id);
  if (eventId) criteoEvent.id = eventId;

  const items = toItems(eventData.item);
  if (items) criteoEvent.item = items;

  const dedupId = toStringOrUndef(eventData.deduplication_page_view_id);
  if (dedupId) criteoEvent.deduplication_page_view_id = dedupId;

  // Build request body
  const body: CriteoRequestBody = {
    version: INTEGRATION_VERSION,
    site_type: siteType,
    account: partnerId,
    id: identity,
    events: [criteoEvent],
  };

  if (event.source?.url) body.full_url = event.source.url;
  if (event.source?.referrer) body.previous_url = event.source.referrer;

  const retailerVisitorId = toStringOrUndef(user.retailer_visitor_id);
  if (retailerVisitorId) body.retailer_visitor_id = retailerVisitorId;

  // Client IP and user agent: a mapped user_data value wins over the
  // auto-fill from { ingest, event }
  const root = createMappingRoot(ingest, event);
  const clientIp = await resolveClient(ip, DEFAULT_IP, root, collector);
  const clientUserAgent = await resolveClient(
    userAgent,
    DEFAULT_USER_AGENT,
    root,
    collector,
  );
  const clientIpAddress = toStringOrUndef(user.ip) ?? clientIp;
  if (clientIpAddress) body.ip = clientIpAddress;

  const useragent = toStringOrUndef(user.useragent) ?? clientUserAgent;
  if (useragent) body.useragent = useragent;

  if (country) body.country = country;
  if (language) body.language = language;

  logger.debug('Calling Criteo Events API', {
    url,
    method: 'POST',
    eventName: criteoEvent.event,
    eventId: criteoEvent.id,
  });

  const sendServerFn = (env as Env)?.sendServer || sendServer;
  await sendServerFn(url, JSON.stringify(body), { timeout: config.timeout });
};

const DEFAULT_IP: WalkerOSMapping.Value = ['ingest.ip', 'event.user.ip'];
const DEFAULT_USER_AGENT: WalkerOSMapping.Value = [
  'ingest.userAgent',
  'event.user.userAgent',
];

/** A client IP or user agent setting resolved to a non-empty string. */
async function resolveClient(
  setting: WalkerOSMapping.Value | false | undefined,
  fallback: WalkerOSMapping.Value,
  root: WalkerOSMapping.Root,
  collector: Collector.Instance,
): Promise<string | undefined> {
  if (setting === false) return undefined;
  const value = await getMappingValue(root, setting ?? fallback, { collector });
  return typeof value === 'string' && value !== '' ? value : undefined;
}
