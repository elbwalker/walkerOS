import type {
  CAPIEvent,
  CAPIRequestBody,
  CustomData,
  Env,
  PushFn,
  UserData,
} from './types';
import type { Collector, Mapping as WalkerOSMapping } from '@walkeros/core';
import {
  createMappingRoot,
  getMappingValue,
  isArray,
  isObject,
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
import { clear, normalizers, oneValue, type UserDataKey } from './hash';

// A silent rule has no bing call of its own: nothing to send.
export const push: PushFn = async function (event, context) {
  if (!context.rule?.silent) await send(event, context);
};

const send: PushFn = async function (event, context) {
  const { config, rule, ingest, env, logger, collector, id } = context;
  const {
    accessToken,
    tagId,
    url = 'https://capi.uet.microsoft.com/v1/',
    doNotHash,
    user_data,
    dataProvider = 'walkerOS',
    continueOnValidationError,
    ip,
    userAgent,
  } = config.settings!;

  const { data: eventData = {} } = mappedData(context, { object: true });

  // Microsoft's event fields go to the event root, any other key into
  // customData
  const rootData: Record<string, unknown> = {};
  const customData: CustomData = {
    ...(isObject(eventData.customData) ? eventData.customData : {}),
  };
  for (const [key, value] of Object.entries(eventData)) {
    if (key === 'userData' || key === 'user_data' || key === 'customData')
      continue;
    if (ROOT_KEYS.some((root) => root === key)) rootData[key] = value;
    else customData[key] = value;
  }
  // The field that keeps an event out of advertising: another value fails
  // before the send.
  const { adStorageConsent } = rootData;
  if (
    adStorageConsent !== undefined &&
    adStorageConsent !== 'G' &&
    adStorageConsent !== 'D'
  )
    throw new StepError('Bing adStorageConsent is not G or D', {
      code: 'mapping',
      retryable: false,
    });
  // Named by a mapping and resolved to nothing, such as behind a denied consent
  // gate: denied, since Microsoft reads an event without the field as granted.
  if (
    adStorageConsent === undefined &&
    mapsKey([config.data, rule?.data], ['adStorageConsent'])
  ) {
    rootData.adStorageConsent = 'D';
    logger.debug('Bing adStorageConsent resolves to nothing, sent as D', {
      event: event.name,
    });
  }

  const userDataCustom = user_data
    ? await getMappingValue(event, { map: user_data }, { collector })
    : {};

  // Client IP and user agent auto-fill, overridden by any mapped value. A key
  // a mapping names gets no default, so a consent gate or condition there that
  // drops the value stays in force.
  const mappings = [
    { map: { userData: { map: user_data } } },
    config.data,
    rule?.data,
  ];
  const named = (key: UserDataKey) =>
    mapsKey(mappings, ['userData', key]) ||
    mapsKey(mappings, ['user_data', key]);
  const root = createMappingRoot(ingest, event);
  const clientIp = await resolveClient(
    ip,
    named('clientIpAddress') ? undefined : DEFAULT_IP,
    root,
    collector,
  );
  const clientUserAgent = await resolveClient(
    userAgent,
    named('clientUserAgent') ? undefined : DEFAULT_USER_AGENT,
    root,
    collector,
  );

  const userData: UserData = {
    ...withoutRemovedKeys(
      withoutRemovedKeys(
        {
          ...(clientIp !== undefined ? { clientIpAddress: clientIp } : {}),
          ...(clientUserAgent !== undefined ? { clientUserAgent } : {}),
          ...(isObject(userDataCustom) ? userDataCustom : {}),
        },
        rule,
        'user_data',
      ),
      rule,
      'userData',
    ),
    // config.data, then the rule's, as the collector layered them; a
    // user_data or userData object is user data, never customData, and
    // `remove` under one name also holds for the other
    ...(isObject(eventData.user_data)
      ? withoutRemovedKeys(eventData.user_data, rule, 'userData')
      : {}),
    ...(isObject(eventData.userData)
      ? withoutRemovedKeys(eventData.userData, rule, 'user_data')
      : {}),
  };

  const {
    userData: hashedUserData,
    dropped,
    unknown,
  } = await hashUserData(userData, normalizers, doNotHash, oneValue, clear);
  const leftOut = leftOutMessage('Bing', { unknown, dropped });
  if (leftOut)
    reportCause(
      collector,
      logger,
      { step: stepId('destination', id), code: 'not-sent' },
      leftOut,
      { event: event.name },
    );

  // Build Bing CAPI event
  const capiEvent: CAPIEvent = {
    // A page view under a rule name arrives renamed and stays custom
    eventType:
      rule?.settings?.eventType ??
      (event.name === 'page view' ? 'pageLoad' : 'custom'),
    eventId: event.id,
    eventTime: Math.round((event.timestamp || Date.now()) / 1000),
    adStorageConsent: 'G',
    ...rootData,
    userData: hashedUserData,
  };

  if (capiEvent.eventType === 'custom' && capiEvent.eventName === undefined) {
    capiEvent.eventName = rule?.name || event.name;
  }

  if (event.source?.url && capiEvent.eventSourceUrl === undefined) {
    capiEvent.eventSourceUrl = event.source.url;
  }

  if (Object.keys(customData).length > 0) {
    capiEvent.customData = customData;
  }

  const body: CAPIRequestBody = {
    data: [capiEvent],
    dataProvider,
  };

  if (continueOnValidationError !== undefined) {
    body.continueOnValidationError = continueOnValidationError;
  }

  const endpoint = `${url}${tagId}/events`;

  logger.debug('Calling Bing UET CAPI', {
    endpoint,
    method: 'POST',
    eventType: capiEvent.eventType,
    eventName: capiEvent.eventName,
    eventId: capiEvent.eventId,
  });

  const sendServerFn = (env as Env)?.sendServer || sendServer;
  const response = await sendServerFn(endpoint, JSON.stringify(body), {
    headers: {
      Authorization: `Bearer ${accessToken}`,
      'Content-Type': 'application/json',
    },
    timeout: config.timeout,
  });

  const removed = removedFields(response.data);
  if (removed.length)
    reportCause(
      collector,
      logger,
      { step: stepId('destination', id), code: 'mapping' },
      `Microsoft removed fields it cannot accept: ${removed.join(', ')}`,
      { event: event.name },
      'warn',
    );
};

/** The event fields a mapping sets; userData and customData are built apart. */
const ROOT_KEYS: ReadonlyArray<keyof CAPIEvent> = [
  'eventType',
  'eventId',
  'eventName',
  'eventTime',
  'eventSourceUrl',
  'adStorageConsent',
  'pageLoadId',
  'referrerUrl',
  'pageTitle',
  'keywords',
];

/**
 * The fields Microsoft removed from an event it accepted, each with its error
 * code: a 200 lists them as warnings. Never the value.
 */
function removedFields(answer: unknown): string[] {
  const error = isObject(answer) ? answer.error : undefined;
  const details =
    isObject(error) && isArray<unknown>(error.details) ? error.details : [];
  return details
    .filter(isObject)
    .filter(({ isWarning }) => isWarning === true)
    .map(({ propertyName, errorCode }) => `${propertyName} ${errorCode}`);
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
