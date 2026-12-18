import type { ConversionEvent, PushFn, RequestBody, UserData } from './types';
import type { Collector, Mapping as WalkerOSMapping } from '@walkeros/core';
import {
  createMappingRoot,
  getMappingValue,
  isArray,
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
  sendServer,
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
  const userDataCustom = user_data
    ? await getMappingValue(event, { map: user_data }, { collector })
    : {};

  // Client IP and user agent auto-fill, overridden by any mapped value
  const root = createMappingRoot(ingest, event);
  const clientIp = await resolveClient(ip, DEFAULT_IP, root, collector);
  const clientUserAgent = await resolveClient(
    userAgent,
    DEFAULT_USER_AGENT,
    root,
    collector,
  );

  const userData: UserData = {
    ...(clientIp !== undefined ? { client_ip_address: clientIp } : {}),
    ...(clientUserAgent !== undefined
      ? { client_user_agent: clientUserAgent }
      : {}),
    // Custom user_data from settings
    ...(isObject(userDataCustom) ? userDataCustom : {}),
    // config.data, then the rule's, as the collector layered them
    ...(isObject(eventData.user_data) ? eventData.user_data : {}),
  };

  const {
    userData: hashedUserData,
    dropped,
    unknown,
  } = await hashUserData(userData, normalizers, doNotHash, [], clear);
  const leftOut = leftOutMessage('Pinterest', { unknown, dropped });
  if (leftOut)
    reportCause(
      collector,
      logger,
      { step: stepId('destination', id), code: 'not-sent' },
      leftOut,
      { event: event.name },
    );

  // Extract custom_data and user_data from eventData, leave the rest
  const {
    user_data: _ud,
    custom_data: eventCustomData,
    ...restEventData
  } = eventData;

  const serverEvent: ConversionEvent = {
    event_name: event.name,
    event_id: event.id,
    event_time: Math.round((event.timestamp || Date.now()) / 1000),
    action_source,
    ...restEventData,
    user_data: hashedUserData,
  };

  // Nest custom_data from mapping
  if (isObject(eventCustomData)) {
    serverEvent.custom_data = eventCustomData as ConversionEvent['custom_data'];
  }

  // Set event_source_url for web events
  if (action_source === 'web' && event.source?.url) {
    serverEvent.event_source_url = event.source.url;
  }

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
