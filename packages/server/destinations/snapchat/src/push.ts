import type {
  CustomData,
  Env,
  PushFn,
  RequestBody,
  Settings,
  SnapchatEvent,
  UserData,
} from './types';
import type { Collector, Mapping as WalkerOSMapping } from '@walkeros/core';
import {
  createMappingRoot,
  getMappingValue,
  isObject,
  mappedData,
  reportCause,
  stepId,
} from '@walkeros/core';
import {
  hashUserData,
  leftOutMessage,
  sendServer,
} from '@walkeros/server-core';
import { clear, normalizers, oneValue } from './hash';

// A silent rule has no snapchat call of its own: nothing to send.
export const push: PushFn = async function (event, context) {
  if (!context.rule?.silent) await send(event, context);
};

const send: PushFn = async function (
  event,
  { config, rule, data, ingest, collector, env, logger, id },
) {
  const {
    accessToken,
    pixelId,
    action_source = 'WEB',
    doNotHash,
    url = 'https://tr.snapchat.com/v3/',
    user_data,
    testMode,
    ip,
    userAgent,
  } = config.settings!;

  const eventData =
    mappedData({ config, rule, data, collector, logger, id }, { object: true })
      .data ?? {};
  const configData = config.data
    ? await getMappingValue(event, config.data, { collector })
    : {};
  const userDataCustom = user_data
    ? await getMappingValue(event, { map: user_data }, { collector })
    : {};

  // Build user_data from three merge sources (priority: later overrides earlier)
  const eventMappedUserData = isObject(eventData.user_data)
    ? (eventData.user_data as UserData)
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
    // Destination config data
    ...(isObject(configData) && isObject(configData.user_data)
      ? (configData.user_data as UserData)
      : {}),
    // Custom user_data from settings
    ...(isObject(userDataCustom) ? (userDataCustom as UserData) : {}),
    // Event mapping data
    ...eventMappedUserData,
  };

  // Hash identity fields
  const {
    userData: hashedUserData,
    dropped,
    unknown,
  } = await hashUserData(userData, normalizers, doNotHash, oneValue, clear);
  const leftOut = leftOutMessage('Snapchat', { unknown, dropped });
  if (leftOut)
    reportCause(
      collector,
      logger,
      { step: stepId('destination', id), code: 'not-sent' },
      leftOut,
      { event: event.name },
    );

  // Build custom_data from mapped event data, excluding the user_data key
  // and any explicit custom_data nesting from the mapping
  const customData: CustomData = {};
  if (isObject(eventData.custom_data)) {
    Object.assign(customData, eventData.custom_data);
  }
  for (const [key, value] of Object.entries(eventData)) {
    if (key === 'user_data' || key === 'custom_data') continue;
    customData[key] = value;
  }

  // Build Snapchat event
  const snapchatEvent: SnapchatEvent = {
    event_name: event.name,
    event_time: Math.round((event.timestamp || Date.now()) / 1000),
    action_source,
    event_id: event.id,
    user_data: hashedUserData,
    custom_data: customData,
  };

  if (action_source === 'WEB' && event.source?.url) {
    snapchatEvent.event_source_url = event.source.url;
  }

  const body: RequestBody = { data: [snapchatEvent] };

  const path = testMode ? 'events/validate' : 'events';
  const endpoint = `${url}${pixelId}/${path}?access_token=${accessToken}`;

  logger.debug('Calling Snapchat Conversions API', {
    endpoint,
    method: 'POST',
    eventName: snapchatEvent.event_name,
    eventId: snapchatEvent.event_id,
  });

  const sendServerFn = (env as Env)?.sendServer || sendServer;
  await sendServerFn(endpoint, JSON.stringify(body), {
    timeout: config.timeout,
  });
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
