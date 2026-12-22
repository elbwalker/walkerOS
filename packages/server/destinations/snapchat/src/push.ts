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
  mapsKey,
  sendServer,
  withoutRemovedKeys,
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

  // Snap's root fields go to the event root, every other key into custom_data
  const rootData: Record<string, unknown> = {};
  const customData: CustomData = isObject(eventData.custom_data)
    ? { ...eventData.custom_data }
    : {};
  for (const [key, value] of Object.entries(eventData)) {
    if (key === 'user_data' || key === 'custom_data') continue;
    if (ROOT_KEYS.some((root) => root === key)) rootData[key] = value;
    else customData[key] = value;
  }
  const options = rootData.data_processing_options;
  if (options !== undefined && !(isArray(options) && options.every(isString)))
    throw new StepError(
      'Snapchat data_processing_options is not a list of strings',
      { code: 'mapping', retryable: false },
    );

  const userDataCustom = user_data
    ? await getMappingValue(event, { map: user_data }, { collector })
    : {};

  // config.data, then the rule's, as the collector layered them
  const eventMappedUserData = isObject(eventData.user_data)
    ? (eventData.user_data as UserData)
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

  const snapchatEvent: SnapchatEvent = {
    event_name: event.name,
    event_time: Math.round((event.timestamp || Date.now()) / 1000),
    action_source,
    event_id: event.id,
    ...rootData,
    user_data: hashedUserData,
    custom_data: customData,
  };

  if (
    snapchatEvent.action_source === 'WEB' &&
    snapchatEvent.event_source_url === undefined &&
    event.source?.url
  )
    snapchatEvent.event_source_url = event.source.url;

  const body: RequestBody = { data: [snapchatEvent] };

  const path = testMode ? 'events/validate' : 'events';
  // Logged without its query: the access token travels there.
  const endpoint = `${url}${pixelId}/${path}`;

  logger.debug('Calling Snapchat Conversions API', {
    endpoint,
    method: 'POST',
    eventName: snapchatEvent.event_name,
    eventId: snapchatEvent.event_id,
  });

  const sendServerFn = (env as Env)?.sendServer || sendServer;
  const response = await sendServerFn(
    `${endpoint}?access_token=${accessToken}`,
    JSON.stringify(body),
    { timeout: config.timeout },
  );
  // Snap can refuse an event inside a 2xx answer.
  if (isObject(response.data) && response.data.status === 'INVALID')
    throw new StepError('Snapchat Conversions API rejected the event', {
      code: 'transport',
      retryable: false,
      body: response.data,
    });
};

/** The fields Snapchat reads at the event root, mapped over the defaults. */
const ROOT_KEYS: ReadonlyArray<keyof SnapchatEvent> = [
  'event_name',
  'event_time',
  'action_source',
  'event_id',
  'event_source_url',
  'app_data',
  'integration',
  'data_processing_options',
];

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
