import type { EventData, PushFn, RequestBody, UserData, Env } from './types';
import type {
  Collector,
  Mapping as WalkerOSMapping,
  WalkerOS,
} from '@walkeros/core';
import {
  createMappingRoot,
  getMappingValue,
  isBoolean,
  isObject,
  isString,
  mappedData,
  reportCause,
  StepError,
  stepId,
} from '@walkeros/core';
import {
  leftOutMessage,
  mapsKey,
  sendServer,
  withoutRemovedKeys,
} from '@walkeros/server-core';
import { hashUser } from './hash';

// A silent rule has no TikTok call of its own: nothing to send.
export const push: PushFn = async function (event, context) {
  if (!context.rule?.silent) await send(event, context);
};

const send: PushFn = async function (event, context) {
  const { config, rule, ingest, collector, env, logger, id } = context;
  const {
    accessToken,
    pixelCode,
    doNotHash,
    test_event_code,
    url = 'https://business-api.tiktok.com/open_api/v1.3/event/track/',
    user_data,
    partner_name,
    ip,
    userAgent,
  } = config.settings ?? {};
  if (!accessToken || !pixelCode)
    throw new StepError('TikTok settings missing, init() not run', {
      code: 'not-ready',
    });

  const { data: eventData = {} } = mappedData(context, { object: true });
  const userDataCustom = user_data
    ? await getMappingValue(event, { map: user_data }, { collector })
    : {};

  // Client IP and user agent auto-fill, overridden by any mapped value. A key
  // a mapping names gets no default, so a consent gate or condition there that
  // drops the value stays in force.
  const mappings = [
    { map: { user_data: { map: user_data } } },
    config.data,
    rule?.data,
  ];
  const named = (key: string) => mapsKey(mappings, ['user_data', key]);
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

  const userData: UserData = {
    ...withoutRemovedKeys(
      {
        ...(clientIp !== undefined ? { ip: clientIp } : {}),
        ...(clientUserAgent !== undefined
          ? { user_agent: clientUserAgent }
          : {}),
        ...(isObject(userDataCustom) ? userDataCustom : {}),
      },
      rule,
      'user_data',
    ),
    // config.data, then the rule's, as the collector layered them
    ...(isObject(eventData.user_data) ? (eventData.user_data as UserData) : {}),
  };
  // TikTok gets phone_number as phone, so removing phone removes both.
  if (rule?.remove?.includes('user_data.phone')) delete userData.phone_number;

  // Every mapped key without a place of its own is a property
  const warned: string[] = [];
  const { event_time, event_id, page, limited_data_use, ad } = eventRoot(
    eventData,
    event,
    warned,
  );
  const properties: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(eventData))
    if (!OUTSIDE_PROPERTIES.includes(key)) properties[key] = value;

  const {
    userData: user,
    dropped,
    unknown,
  } = await hashUser(userData, doNotHash);
  const step = stepId('destination', id);
  // One line per push: the cause log keeps one line per step and code.
  const leftOut = [leftOutMessage('TikTok', { unknown, dropped })];
  if (limited_data_use && !user.ip)
    leftOut.push('TikTok limited_data_use does not apply: the event has no ip');
  if (leftOut.some(isString))
    reportCause(
      collector,
      logger,
      { step, code: 'not-sent' },
      leftOut.filter(isString).join('. '),
      { event: event.name },
    );
  if (warned.length)
    reportCause(
      collector,
      logger,
      { step, code: 'mapping' },
      `TikTok sent as mapped: ${warned.join(', ')}`,
      { event: event.name },
      'warn',
    );

  // Events API 2.0 item: user, page and properties per event
  const tiktokEvent: EventData = {
    event: event.name,
    event_time,
    event_id,
    user: Object.keys(user).length > 0 ? user : undefined,
    page,
    limited_data_use,
    ad,
    properties,
  };

  const body: RequestBody = {
    event_source: 'web',
    event_source_id: pixelCode,
    ...(partner_name ? { partner_name } : {}),
    data: [tiktokEvent],
  };

  if (test_event_code) body.test_event_code = test_event_code;

  logger.debug('Calling TikTok Events API', {
    endpoint: url,
    method: 'POST',
    eventName: tiktokEvent.event,
    eventId: tiktokEvent.event_id,
  });

  const sendServerFn = (env as Env)?.sendServer || sendServer;
  let answer: unknown;
  try {
    const response = await sendServerFn(url, JSON.stringify(body), {
      headers: {
        'Access-Token': accessToken,
        'Content-Type': 'application/json',
      },
      timeout: config.timeout,
    });
    answer = response.data;
  } catch (error) {
    const rejected =
      error instanceof StepError && rejection(error.body, error.status);
    throw rejected || error;
  }
  const rejected = rejection(answer);
  if (rejected) throw rejected;
};

/** Too many calls: per app or token, per advertiser, per pixel code. */
const RATE_LIMIT_CODES: readonly number[] = [40100, 40016, 40133, 40132];

/**
 * The failure a non-zero `code` in TikTok's answer stands for
 * (`{ code: 0, message: 'OK' }` on success). TikTok lets the code decide, not
 * the HTTP status, which can be 200. A rate limit and a server error (5xxxx)
 * can pass on a retry, a rejected event cannot. The body stays on the error.
 */
function rejection(data: unknown, status?: number): StepError | undefined {
  if (!isObject(data) || typeof data.code !== 'number' || data.code === 0)
    return;
  return new StepError(
    `TikTok Events API rejected the event (code ${data.code})`,
    {
      code: 'transport',
      status,
      retryable: RATE_LIMIT_CODES.includes(data.code) || data.code >= 50000,
      body: data,
    },
  );
}

/** The mapped keys with a place of their own, never sent in properties. */
const OUTSIDE_PROPERTIES = [
  'user_data',
  'event_time',
  'event_id',
  'page',
  'limited_data_use',
  'ad',
];

/**
 * The fields TikTok reads at the root of a web event: a mapped value over the
 * event's own time, id and page. One outside TikTok's documented type is named
 * in `warned`; limited_data_use of another type fails, since the opt-out could
 * then silently not apply.
 */
function eventRoot(
  data: WalkerOS.AnyObject,
  event: WalkerOS.Event,
  warned: string[],
): Pick<
  EventData,
  'event_time' | 'event_id' | 'page' | 'limited_data_use' | 'ad'
> {
  const { event_time, event_id, limited_data_use, ad } = data;
  if (limited_data_use !== undefined && !isBoolean(limited_data_use))
    throw new StepError('TikTok limited_data_use is not true or false', {
      code: 'mapping',
      retryable: false,
    });

  if (event_time !== undefined && !Number.isInteger(event_time))
    warned.push('event_time (not an integer)');
  if (event_id !== undefined && !isString(event_id))
    warned.push('event_id (not text)');
  const page = pageOf(data.page, event.source);
  if (page !== undefined && !isObject(page))
    warned.push('page (not an object)');
  if (ad !== undefined && !isObject(ad)) warned.push('ad (not an object)');

  return {
    event_time:
      event_time ?? Math.round((event.timestamp || Date.now()) / 1000),
    // TikTok could count two events with an empty id as one
    event_id: event_id === undefined || event_id === '' ? event.id : event_id,
    page,
    limited_data_use,
    ad,
  };
}

/** The mapped page over the source's URL and referrer; none without a URL. */
function pageOf(mapped: unknown, source?: WalkerOS.Source): unknown {
  if (mapped !== undefined && !isObject(mapped)) return mapped;
  const url = source?.url || undefined;
  if (!url && !Object.keys(mapped ?? {}).length) return undefined;
  return { url, referrer: source?.referrer || undefined, ...mapped };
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
