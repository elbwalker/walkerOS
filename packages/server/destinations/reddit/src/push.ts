import type {
  ConversionEvent,
  EventType,
  PushFn,
  RequestBody,
  TrackingType,
  UserData,
} from './types';
import type { Collector, Mapping as WalkerOSMapping } from '@walkeros/core';
import {
  createMappingRoot,
  getMappingValue,
  isArray,
  isBoolean,
  isObject,
  isString,
  mappedData,
  reportCause,
  StepError,
  stepId,
} from '@walkeros/core';
import {
  hashUserData,
  leftOutMessage,
  mapsKey,
  sendServer,
  withoutRemovedKeys,
} from '@walkeros/server-core';
import { clear, normalizers, oneValue } from './hash';

const STANDARD_TRACKING_TYPES: ReadonlySet<TrackingType> =
  new Set<TrackingType>([
    'PageVisit',
    'ViewContent',
    'Search',
    'AddToCart',
    'AddToWishlist',
    'Purchase',
    'Lead',
    'SignUp',
    'Custom',
  ]);

function isStandardTrackingType(name: string): name is TrackingType {
  return STANDARD_TRACKING_TYPES.has(name as TrackingType);
}

function buildEventType(name: string): EventType {
  if (isStandardTrackingType(name) && name !== 'Custom') {
    return { tracking_type: name };
  }
  return { tracking_type: 'Custom', custom_event_name: name };
}

// A silent rule has no reddit call of its own: nothing to send.
export const push: PushFn = async function (event, context) {
  if (!context.rule?.silent) await send(event, context);
};

const send: PushFn = async function (event, context) {
  const { config, rule, ingest, env, logger, collector, id } = context;
  const {
    accessToken,
    pixelId,
    action_source,
    doNotHash,
    test_mode,
    url = 'https://ads-api.reddit.com/api/v2.0/conversions/events/',
    user_data,
    ip,
    userAgent,
  } = config.settings!;

  const { data: eventData = {} } = mappedData(context, { object: true });

  // Only the event fields Reddit defines go to the event root
  const rootData: Record<string, unknown> = {};
  const otherKeys: string[] = [];
  for (const [key, value] of Object.entries(eventData)) {
    if (APART_KEYS.includes(key)) continue;
    if (ROOT_KEYS.some((root) => root === key)) rootData[key] = value;
    else otherKeys.push(key);
  }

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
  const named = (key: string) =>
    mapsKey(mappings, ['user_data', key]) || mapsKey(mappings, ['user', key]);
  const root = createMappingRoot(ingest, event);
  const clientIp = await resolveClient(
    ip,
    named('ip_address') ? undefined : DEFAULT_IP,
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
      withoutRemovedKeys(
        {
          ...(clientIp !== undefined ? { ip_address: clientIp } : {}),
          ...(clientUserAgent !== undefined
            ? { user_agent: clientUserAgent }
            : {}),
          ...(isObject(userDataCustom) ? userDataCustom : {}),
        },
        rule,
        'user_data',
      ),
      rule,
      'user',
    ),
    // config.data, then the rule's, as the collector layered them; `remove`
    // under one name also holds for the other
    ...(isObject(eventData.user_data)
      ? withoutRemovedKeys(eventData.user_data, rule, 'user')
      : {}),
    ...(isObject(eventData.user)
      ? withoutRemovedKeys(eventData.user, rule, 'user_data')
      : {}),
  };

  for (const [key, [type, valid]] of Object.entries(PROTECTION)) {
    const value: unknown = Reflect.get(userData, key);
    if (value !== undefined && !valid(value))
      throw new StepError(`Reddit user.${key} is not ${type}`, {
        code: 'mapping',
        retryable: false,
      });
  }

  const {
    userData: user,
    dropped,
    unknown,
  } = await hashUserData(userData, normalizers, doNotHash, oneValue, clear);
  const step = stepId('destination', id);
  const leftOut = [leftOutMessage('Reddit', { unknown, dropped })];
  if (otherKeys.length)
    leftOut.push(
      `Reddit event keys ${otherKeys.join(', ')} left out: map business data under event_metadata, and identity, opt_out and data_processing_options under user`,
    );
  // One line per push: the cause log keeps one line per step and code.
  if (leftOut.some(isString))
    reportCause(
      collector,
      logger,
      { step, code: 'not-sent' },
      leftOut.filter(isString).join('. '),
      { event: event.name },
    );

  const { event_metadata: eventMetadata, click_id: eventClickId } = eventData;

  const timestampMs = event.timestamp || Date.now();

  const serverEvent: ConversionEvent = {
    event_at: new Date(timestampMs).toISOString(),
    event_at_ms: timestampMs,
    event_type: buildEventType(event.name),
    ...(action_source ? { action_source } : {}),
    ...rootData,
    user,
  };

  const warned: string[] = [];
  const clickId = isBlank(eventClickId) ? undefined : eventClickId;
  if (clickId !== undefined && !isString(clickId))
    warned.push('click_id (not text)');
  const metadata = isBlank(eventMetadata) ? {} : eventMetadata;
  if (!isObject(metadata)) warned.push('event_metadata (not an object)');

  // Merge event_metadata with auto-populated conversion_id (event.id for dedup)
  serverEvent.event_metadata = isObject(metadata)
    ? { conversion_id: event.id, ...metadata }
    : metadata;
  serverEvent.click_id = clickId;
  if (warned.length)
    reportCause(
      collector,
      logger,
      { step, code: 'mapping' },
      `Reddit sent as mapped: ${warned.join(', ')}`,
      { event: event.name },
      'warn',
    );

  const body: RequestBody = {
    ...(test_mode ? { test_mode: true } : {}),
    events: [serverEvent],
  };

  const endpoint = `${url}${pixelId}`;

  logger.debug('Calling Reddit API', {
    endpoint,
    method: 'POST',
    trackingType: serverEvent.event_type.tracking_type,
    eventId: isObject(serverEvent.event_metadata)
      ? serverEvent.event_metadata.conversion_id
      : undefined,
  });

  const sendServerFn = env?.sendServer || sendServer;
  const response = await sendServerFn(endpoint, JSON.stringify(body), {
    headers: { Authorization: `Bearer ${accessToken}` },
    timeout: config.timeout,
  });
  if (!checkResponse(response.data, body.events.length))
    reportCause(
      collector,
      logger,
      { step, code: 'unconfirmed' },
      'Reddit answered without a processed count',
      { event: event.name },
    );
};

/** Reddit's event fields a mapping sets as they are. */
const ROOT_KEYS: ReadonlyArray<keyof ConversionEvent> = [
  'event_at',
  'event_at_ms',
  'event_type',
  'action_source',
];

/** The mapped keys the event is built from field by field. */
const APART_KEYS = ['user', 'user_data', 'event_metadata', 'click_id'];

/** The fields that keep data from Reddit: another type fails before the send. */
const PROTECTION = {
  opt_out: ['true or false', isBoolean],
  data_processing_options: [
    'an object with a list of modes',
    (value) => isObject(value) && isArray(value.modes),
  ],
} satisfies Partial<
  Record<keyof UserData, [string, (value: unknown) => boolean]>
>;

/** Nothing mapped: no value, or text without a character. */
const isBlank = (value: unknown): boolean =>
  value === undefined ||
  value === null ||
  (isString(value) && value.trim() === '');

/** The count in Reddit's 200 answer, in test mode the events validated. */
const CONFIRMED =
  /^(?:Successfully processed|In test mode\.) (\d+) conversion events\b/;

/**
 * Reddit answers HTTP 200 with a message that counts the events it processed
 * ("Successfully processed 1 conversion events."), in test mode the events it
 * validated. A message that does not count every event sent fails the push,
 * not retryable; the body stays on the error. False for an answer without a
 * message, which tells nothing about the events.
 */
function checkResponse(data: unknown, sent: number): boolean {
  if (!isObject(data) || !isString(data.message)) return false;
  const confirmed = CONFIRMED.exec(data.message);
  if (confirmed && Number(confirmed[1]) >= sent) return true;
  throw new StepError('Reddit Conversions API did not process the event', {
    code: 'transport',
    retryable: false,
    body: data,
  });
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
