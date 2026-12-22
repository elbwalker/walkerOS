import type {
  BodyParameters,
  CustomerInformationParameters,
  PushFn,
  ServerEventParameters,
  Env,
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
import { clear, getNormalizers } from './hash';

// A silent rule has no meta call of its own: nothing to send.
export const push: PushFn = async function (event, context) {
  if (!context.rule?.silent) await send(event, context);
};

const send: PushFn = async function (event, context) {
  const { config, rule, ingest, collector, env, logger, id } = context;
  const {
    accessToken,
    pixelId,
    action_source = 'website',
    doNotHash,
    test_event_code,
    url = 'https://graph.facebook.com/v22.0/',
    user_data,
    ip,
    userAgent,
  } = config.settings!;

  const { data: eventData = {} } = mappedData(context, { object: true });

  // Only Meta's server event parameters go to the event root
  const rootData: Record<string, unknown> = {};
  const otherKeys: string[] = [];
  for (const [key, value] of Object.entries(eventData)) {
    if (key === 'user_data') continue;
    if (ROOT_KEYS.some((root) => root === key)) rootData[key] = value;
    else otherKeys.push(key);
  }
  for (const [key, [type, valid]] of Object.entries(PROTECTION))
    if (rootData[key] !== undefined && !valid(rootData[key]))
      throw new StepError(`Meta ${key} is not ${type}`, {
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

  const userData: CustomerInformationParameters = {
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

  if (userData.fbclid) {
    if (!rule?.remove?.includes('user_data.fbc'))
      userData.fbc = formatClickId(
        userData.fbclid,
        collector?.session?.start || event.timestamp,
      );
    delete userData.fbclid;
  }

  const {
    userData: hashedUserData,
    dropped,
    unknown,
  } = await hashUserData(
    userData,
    getNormalizers(logger),
    doNotHash,
    [],
    clear,
  );
  const leftOut = [leftOutMessage('Meta', { unknown, dropped })];
  if (otherKeys.length)
    leftOut.push(
      `Meta event keys ${otherKeys.join(', ')} left out: map business data under custom_data and identity under user_data`,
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

  const serverEvent: ServerEventParameters = {
    event_name: event.name,
    event_id: event.id,
    event_time: Math.round((event.timestamp || Date.now()) / 1000),
    action_source,
    ...rootData,
    user_data: hashedUserData,
  };

  if (
    serverEvent.action_source === 'website' &&
    serverEvent.event_source_url === undefined &&
    event.source?.url
  )
    serverEvent.event_source_url = event.source.url;

  const body: BodyParameters = { data: [serverEvent] };

  // Test event code
  if (test_event_code) body.test_event_code = test_event_code;

  const endpoint = `${url.replace(/\/+$/, '')}/${pixelId}/events`;
  logger.debug('Calling Meta API', {
    endpoint,
    method: 'POST',
    eventName: serverEvent.event_name,
    eventId: serverEvent.event_id,
  });

  const sendServerFn = env?.sendServer || sendServer;
  await sendServerFn(endpoint, JSON.stringify(body), {
    headers: {
      Authorization: `Bearer ${accessToken}`,
    },
    timeout: config.timeout,
  });
};

/** Meta's server event parameters a mapping sets; user_data is built apart. */
const ROOT_KEYS: ReadonlyArray<keyof ServerEventParameters> = [
  'event_name',
  'event_time',
  'custom_data',
  'event_source_url',
  'opt_out',
  'event_id',
  'action_source',
  'messaging_channel',
  'data_processing_options',
  'data_processing_options_country',
  'data_processing_options_state',
  'app_data',
  'referrer_url',
  'original_event_data',
  'customer_segmentation',
];

/** The fields that keep data from Meta: another type fails before the send. */
const PROTECTION = {
  opt_out: ['true or false', isBoolean],
  data_processing_options: [
    'a list of strings',
    (value) => isArray(value) && value.every(isString),
  ],
  data_processing_options_country: ['an integer', Number.isInteger],
  data_processing_options_state: ['an integer', Number.isInteger],
} satisfies Partial<
  Record<keyof ServerEventParameters, [string, (value: unknown) => boolean]>
>;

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

function formatClickId(clickId: unknown, time?: number): string | undefined {
  // https://developers.facebook.com/docs/marketing-api/conversions-api/parameters/fbp-and-fbc#2--format-clickid

  if (!clickId) return;

  // Version is always "fb"
  const version = 'fb';

  // Subdomain ('com' = 0, 'example.com' = 1, 'www.example.com' = 2)
  const subdomainIndex = '1';

  // Get the current timestamp in milliseconds (or when the fbclid was observed)
  const creationTime = time || Date.now();

  return `${version}.${subdomainIndex}.${creationTime}.${clickId}`;
}
