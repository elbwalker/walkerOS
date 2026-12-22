import type {
  CriteoEmailHashes,
  CriteoEvent,
  CriteoIdentity,
  CriteoRequestBody,
  Env,
  PushFn,
  SiteType,
} from './types';
import type { Collector, Mapping as WalkerOSMapping } from '@walkeros/core';
import {
  createMappingRoot,
  getMappingValue,
  isArray,
  isNumber,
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
  mapsKey,
  sendServer,
  withoutRemovedKeys,
} from '@walkeros/server-core';
import { clear, normalizers, oneValue, type UserDataKey } from './hash';
import { DEFAULT_URL } from './config';

const INTEGRATION_VERSION = 'walkeros_criteo_1.0.0';

/**
 * Criteo takes an email in three hashed forms:
 * - md5: MD5 of lowercased/trimmed email
 * - sha256: SHA-256 of lowercased/trimmed email
 * - sha256_md5: SHA-256 of the MD5 hex string
 *
 * md5 and sha256_md5 are derived from the raw email, so an email listed in
 * doNotHash, a SHA-256 digest, only sets `sha256`.
 *
 * https://guides.criteotilt.com/onetag/s2s/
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

function toIsoTimestamp(ts: unknown): string {
  if (typeof ts === 'number' && Number.isFinite(ts)) {
    return new Date(ts).toISOString();
  }
  if (typeof ts === 'string' && ts) return ts;
  return new Date().toISOString();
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
    siteType,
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
  const resolvedUserData: Record<string, unknown> = {
    ...withoutRemovedKeys(
      isObject(userDataCustom) ? userDataCustom : {},
      rule,
      'user_data',
    ),
    // config.data, then the rule's, as the collector layered them
    ...(isObject(eventData.user_data) ? eventData.user_data : {}),
  };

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

  // Only the event fields of Criteo's S2S reference are sent
  const eventFields: Record<string, unknown> = {};
  const otherKeys: string[] = [];
  for (const [key, value] of Object.entries(eventData)) {
    if (key === 'user_data') continue;
    if (EVENT_KEYS.some((name) => name === key)) eventFields[key] = value;
    else otherKeys.push(key);
  }
  const problems = eventProblems(eventFields);
  // A loop over nested also meets entities that are no product: without a
  // product ID they stay out, unless no entry has one.
  if (isArray<unknown>(eventFields.item)) {
    const products = eventFields.item.filter(
      (entry) => !isObject(entry) || isScalar(entry.id),
    );
    if (products.length) eventFields.item = products;
  }

  // One line per push: the cause log keeps one line per step and code.
  const leftOut = [leftOutMessage('Criteo', { unknown, dropped })];
  if (otherKeys.length)
    leftOut.push(
      `Criteo event keys ${otherKeys.join(', ')} left out: Criteo defines no such event field, and identity goes under user_data`,
    );
  if (leftOut.some(isString))
    reportCause(
      collector,
      logger,
      { step: stepId('destination', id), code: 'not-sent' },
      leftOut.filter(isString).join('. '),
      { event: event.name },
    );

  // Build event object
  const criteoEventName =
    (typeof rule?.name === 'string' && rule.name) || event.name;

  const criteoEvent: CriteoEvent = {
    event: criteoEventName,
    timestamp: toIsoTimestamp(event.timestamp),
    ...eventFields,
  };

  // Build identity block. An empty GUM ID is none: Criteo would tie the event
  // to a user that does not exist.
  const identity: CriteoIdentity = {
    mapping_key: callerId,
    ...given({ mapped_user_id: user.mapped_user_id }),
  };
  const sha256 = user.email;
  const emails = !isString(sha256)
    ? undefined
    : doNotHash?.includes('email')
      ? { sha256 }
      : await emailHashes(sha256, String(resolvedUserData.email));
  // Next to a GUM ID Criteo reads the email from alternate_ids, else from id
  const hasGumId = identity.mapped_user_id !== undefined;
  if (emails && !hasGumId) identity.email = emails;
  const alternateIds =
    emails && hasGumId
      ? Object.entries(emails).map(([hash_method, value]) => ({
          type: 'email',
          hash_method,
          value,
        }))
      : undefined;

  // Client IP and user agent: a mapped user_data value wins over the
  // auto-fill from { ingest, event }. A key a mapping names gets no default, so
  // a consent gate or condition there that drops the value stays in force.
  const mappings = [
    { map: { user_data: { map: user_data } } },
    config.data,
    rule?.data,
  ];
  const named = (key: UserDataKey) => mapsKey(mappings, ['user_data', key]);
  const root = createMappingRoot(ingest, event);
  const clientIp = await resolveClient(
    ip,
    named('ip') ? undefined : DEFAULT_IP,
    root,
    collector,
  );
  const clientUserAgent = await resolveClient(
    userAgent,
    named('user_agent') ? undefined : DEFAULT_USER_AGENT,
    root,
    collector,
  );
  const client = withoutRemovedKeys(
    { ip: clientIp, user_agent: clientUserAgent },
    rule,
    'user_data',
  );
  const agent = user.user_agent ?? client.user_agent;

  // Build request body
  const body: CriteoRequestBody = {
    version: INTEGRATION_VERSION,
    site_type: siteType ?? siteTypeOf(agent),
    account: partnerId,
    id: identity,
    ...given({ alternate_ids: alternateIds }),
    events: [criteoEvent],
    ...given({
      full_url: event.source?.url,
      previous_url: event.source?.referrer,
      retailer_visitor_id: user.retailer_visitor_id,
      ip: user.ip ?? client.ip,
      user_agent: agent,
    }),
  };

  const offReference = [
    ...problems,
    ...clear.filter((key) => {
      const value = user[key];
      return value !== undefined && value !== '' && !isScalar(value);
    }),
  ];
  if (offReference.length)
    reportCause(
      collector,
      logger,
      { step: stepId('destination', id), code: 'mapping' },
      `Criteo fields not in Criteo's S2S reference: ${offReference.join(', ')}`,
      { event: event.name },
      'warn',
    );

  logger.debug('Calling Criteo Events API', {
    url,
    method: 'POST',
    eventName: criteoEvent.event,
    eventId: criteoEvent.id,
  });

  const sendServerFn = (env as Env)?.sendServer || sendServer;
  const { data: answer } = await sendServerFn(url, JSON.stringify(body), {
    timeout: config.timeout,
  });

  // Criteo answers every request with 200 and names a refusal in the body.
  if (answer === '')
    reportCause(
      collector,
      logger,
      { step: stepId('destination', id), code: 'unconfirmed' },
      'Criteo answered 200 with an empty body: the payload may be malformed',
      { event: event.name },
      'warn',
    );
  const errors =
    isObject(answer) && isArray<unknown>(answer.errors) ? answer.errors : [];
  // It names a missing email also for an event it takes by its GUM ID.
  if (errors.some((error) => !hasGumId || error !== 'UserIdentifierMissing'))
    throw new StepError('Criteo Events API refused the event', {
      code: 'transport',
      retryable: false,
      body: answer,
    });
};

/** The event fields of Criteo's S2S reference besides the event name. */
const EVENT_KEYS: ReadonlyArray<keyof CriteoEvent> = [
  'timestamp',
  'id',
  'item',
  'currency',
  'dd',
  'category',
  'keywords',
  'store_id',
  'delivery',
  'user_segment',
  'checkin_date',
  'checkout_date',
  'nbra',
  'nbrc',
  'nbri',
  'nbrr',
];

const isScalar = (value: unknown) =>
  isNumber(value) || (isString(value) && value !== '');
const isAmount = (value: unknown) =>
  isNumber(value) ||
  (isString(value) && value.trim() !== '' && Number.isFinite(Number(value)));

const ITEM_FIELDS: Record<string, (value: unknown) => boolean> = {
  id: isScalar,
  price: isAmount,
  quantity: isAmount,
};

/**
 * The mapped event fields in another form than Criteo's reference gives them.
 * There item is a product ID, a list of them or a list of
 * { id, price, quantity }, store_id is one ID or a list, and every other field
 * is one value.
 */
function eventProblems(fields: Record<string, unknown>): string[] {
  const problems = Object.entries(fields).flatMap(([key, value]) => {
    const listed = key === 'item' || key === 'store_id';
    const entries = listed && isArray<unknown>(value) ? value : [value];
    return entries.flatMap((entry) => {
      if (key === 'item' && isArray(value) && isObject(entry))
        return [
          ...new Set([...Object.keys(ITEM_FIELDS), ...Object.keys(entry)]),
        ]
          .filter(
            (name) =>
              !Object.hasOwn(ITEM_FIELDS, name) ||
              !ITEM_FIELDS[name](entry[name]),
          )
          .map((name) => `item.${name}`);
      return isScalar(entry) ? [] : [key];
    });
  });
  return [...new Set(problems)];
}

/** The fields that hold a value. */
function given(fields: Record<string, unknown>): Record<string, unknown> {
  return Object.fromEntries(
    Object.entries(fields).filter(
      ([, value]) => value !== undefined && value !== '',
    ),
  );
}

/** The device type of a user agent, by the test Criteo's own tag runs. */
function siteTypeOf(agent: unknown): SiteType {
  const text = isString(agent) ? agent : '';
  if (/iPad/.test(text)) return 't';
  return /Mobile|iP(hone|od)|Android|BlackBerry|IEMobile|Silk/.test(text)
    ? 'm'
    : 'd';
}

const DEFAULT_IP: WalkerOSMapping.Value = ['ingest.ip', 'event.user.ip'];
const DEFAULT_USER_AGENT: WalkerOSMapping.Value = [
  'ingest.userAgent',
  'event.user.userAgent',
];

/**
 * A client IP or user agent setting resolved to a non-empty string. Without a
 * setting the fallback applies; without a fallback nothing is filled.
 */
async function resolveClient(
  setting: WalkerOSMapping.Value | false | undefined,
  fallback: WalkerOSMapping.Value | undefined,
  root: WalkerOSMapping.Root,
  collector: Collector.Instance,
): Promise<string | undefined> {
  if (setting === false) return undefined;
  const value = await getMappingValue(root, setting ?? fallback, { collector });
  return typeof value === 'string' && value !== '' ? value : undefined;
}
