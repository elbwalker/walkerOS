import type { ConversionEvent, PushFn, RequestBody, UserData } from './types';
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
import { clear, normalizers } from './hash';

// A silent rule has no Pinterest call of its own: nothing to send.
export const push: PushFn = async function (event, context) {
  if (!context.rule?.silent) await send(event, context);
};

const send: PushFn = async function (
  event,
  { config, rule, data, ingest, env, logger, collector, id },
) {
  if (!config.settings)
    throw new StepError('Pinterest settings missing, init() not run', {
      code: 'not-ready',
    });
  const {
    accessToken,
    adAccountId,
    action_source = 'web',
    doNotHash,
    test,
    url = 'https://api.pinterest.com/v5/',
    user_data,
    partner_name,
    ip,
    userAgent,
  } = config.settings;

  const eventData =
    mappedData({ config, rule, data, collector, logger, id }, { object: true })
      .data ?? {};

  // Only the event fields Pinterest defines go to the event root
  const rootData: Record<string, unknown> = {};
  const otherKeys: string[] = [];
  for (const [key, value] of Object.entries(eventData)) {
    if (key === 'user_data' || key === 'custom_data') continue;
    if (ROOT_KEYS.some((root) => root === key)) rootData[key] = value;
    else otherKeys.push(key);
  }
  // The field that tells Pinterest the user opted out of tracking: another type
  // fails before the send.
  if (rootData.opt_out !== undefined && !isBoolean(rootData.opt_out))
    throw new StepError('Pinterest opt_out is not true or false', {
      code: 'mapping',
      retryable: false,
    });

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
    named('client_ip_address') ? undefined : DEFAULT_IP,
    root,
    collector,
  );
  const clientUserAgent = await resolveClient(
    userAgent,
    named('client_user_agent') ? undefined : DEFAULT_USER_AGENT,
    root,
    collector,
  );

  const userData: UserData = {
    ...withoutRemovedKeys(
      {
        ...(clientIp !== undefined ? { client_ip_address: clientIp } : {}),
        ...(clientUserAgent !== undefined
          ? { client_user_agent: clientUserAgent }
          : {}),
        ...(isObject(userDataCustom) ? userDataCustom : {}),
      },
      rule,
      'user_data',
    ),
    // config.data, then the rule's, as the collector layered them
    ...(isObject(eventData.user_data) ? eventData.user_data : {}),
  };

  const {
    userData: hashedUserData,
    dropped,
    unknown,
  } = await hashUserData(userData, normalizers, doNotHash, [], clear);
  const leftOut = [leftOutMessage('Pinterest', { unknown, dropped })];
  if (otherKeys.length)
    leftOut.push(
      `Pinterest event keys ${otherKeys.join(', ')} left out: map business data under custom_data and identity under user_data`,
    );
  // One line per push: the cause log keeps one line per step and code.
  if (leftOut.some(isString))
    reportCause(
      collector,
      logger,
      { step: stepId('destination', id), code: 'not-sent' },
      leftOut.filter(isString).join('. '),
      { event: event.name },
    );

  const eventCustomData = eventData.custom_data;

  const serverEvent: ConversionEvent = {
    event_name: event.name,
    event_id: event.id,
    event_time: Math.round((event.timestamp || Date.now()) / 1000),
    action_source,
    ...rootData,
    user_data: hashedUserData,
  };

  // Nest custom_data from mapping
  if (isObject(eventCustomData)) {
    serverEvent.custom_data = eventCustomData as ConversionEvent['custom_data'];
  }

  if (
    serverEvent.action_source === 'web' &&
    serverEvent.event_source_url === undefined &&
    event.source?.url
  )
    serverEvent.event_source_url = event.source.url;

  // Add partner_name from settings
  if (partner_name) {
    serverEvent.partner_name = partner_name;
  }

  const offType = offTypeValues(hashedUserData, eventCustomData);
  if (offType.length)
    reportCause(
      collector,
      logger,
      { step: stepId('destination', id), code: 'mapping' },
      `Pinterest values sent as mapped outside its documented type: ${offType.join(', ')}`,
      { event: event.name },
      'warn',
    );

  const body: RequestBody = { data: [serverEvent] };

  // Build endpoint URL
  const testParam = test ? '?test=true' : '';
  const endpoint = `${url}ad_accounts/${adAccountId}/events${testParam}`;

  logger.debug('Calling Pinterest API', {
    endpoint,
    method: 'POST',
    eventName: serverEvent.event_name,
    eventId: serverEvent.event_id,
  });

  const sendServerFn = env?.sendServer || sendServer;
  const response = await sendServerFn(endpoint, JSON.stringify(body), {
    headers: { Authorization: `Bearer ${accessToken}` },
    timeout: config.timeout,
  });
  checkResponse(response.data);
};

/**
 * Pinterest's event fields a mapping sets; user_data and custom_data are built
 * apart.
 */
const ROOT_KEYS: ReadonlyArray<keyof ConversionEvent> = [
  'event_name',
  'event_time',
  'event_id',
  'action_source',
  'event_source_url',
  'opt_out',
  'advertiser_tracking_enabled',
  'partner_name',
  'app_id',
  'app_name',
  'app_version',
  'device_brand',
  'device_carrier',
  'device_model',
  'device_type',
  'os_version',
  'language',
  'wifi',
  'device_info',
  'app_info',
];

/**
 * Pinterest answers HTTP 200 with a per-event `status` and reports an event
 * it did not process as `failed` (with its `error_message`). A rejected
 * event fails the push, not retryable; the body stays on the error.
 */
function checkResponse(data: unknown): void {
  if (!isObject(data) || !Array.isArray(data.events)) return;
  const failed = data.events.filter(
    (result) => isObject(result) && result.status === 'failed',
  ).length;
  if (!failed) return;
  throw new StepError('Pinterest Conversions API rejected the event', {
    code: 'transport',
    retryable: false,
    body: data,
  });
}

/**
 * The mapped values whose type is not the one Pinterest documents, named for
 * the WARN: a hashed user_data key takes a list, value, predicted_ltv and an
 * item_price a string.
 */
function offTypeValues(
  userData: Record<string, unknown>,
  customData: unknown,
): string[] {
  const names = Object.keys(normalizers)
    .filter((key) => userData[key] !== undefined && !isArray(userData[key]))
    .map((key) => `${key} (not a list)`);
  if (!isObject(customData)) return names;
  for (const key of ['value', 'predicted_ltv'])
    if (customData[key] !== undefined && !isString(customData[key]))
      names.push(`${key} (not a string)`);
  if (
    isArray(customData.contents) &&
    customData.contents.some(
      (item) =>
        isObject(item) &&
        item.item_price !== undefined &&
        !isString(item.item_price),
    )
  )
    names.push('contents[].item_price (not a string)');
  return names;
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
