import type { PushFn } from './types';
import type { IngestEventsRequest } from './types';
import type {
  Collector,
  SendResponse,
  WalkerOS,
  Mapping as WalkerOSMapping,
} from '@walkeros/core';
import {
  createMappingRoot,
  getMappingValue,
  isArray,
  isObject,
  mappedData,
  isString,
  reportCause,
  resolveDestinationTimeout,
  StepError,
  stepId,
} from '@walkeros/core';
import { sendServer } from '@walkeros/server-core';
import {
  DEFAULT_CONSENT_MODE_MAPPING,
  normalizeEventName,
  resolveConsentMode,
  toGoogleClientId,
  toGoogleSessionId,
} from '@walkeros/transformer-ga4';
import { formatEvent, isBlank } from './format';
import { getAuthHeaders } from './auth';
import { getConfig } from './config';
import { fieldWarningsOf, refusalMessage, rpcStatusOf } from './answer';

// A silent rule has no Data Manager call of its own: nothing to send.
export const push: PushFn = async function (event, context) {
  return context.rule?.silent ? undefined : send(event, context);
};

async function send(
  event: WalkerOS.Event,
  {
    config,
    data,
    ingest,
    collector,
    env,
    logger,
    id,
    rule,
  }: Parameters<PushFn>[1],
): Promise<{ requestId: string } | undefined> {
  // Validate config and get typed settings
  const validatedConfig = getConfig(config);
  const {
    destinations,
    eventSource,
    validateOnly = false,
    url = 'https://datamanager.googleapis.com/v1',
    como,
    userData,
    userId,
    clientId,
    appInstanceId,
    sessionAttributes,
    location,
    ip,
    userAgent,
    doNotHash,
  } = validatedConfig.settings;

  const googleAds = destinations.some(
    (d) => d.operatingAccount?.accountType === 'GOOGLE_ADS',
  );
  // Google Analytics needs an event name and a client ID: both default from
  // the walkerOS event, the client ID in Google's two-number form.
  const googleAnalytics = destinations.some(
    (d) => d.operatingAccount?.accountType === 'GOOGLE_ANALYTICS_PROPERTY',
  );
  // A key the step's own mapping names gets no default, so a consent gate or
  // condition there that drops the value stays in force.
  const named = (...path: string[]) =>
    [validatedConfig.data, rule?.data].some((data) => mapsKey(data, path));
  // A setting set to false sends none.
  const resolveSetting = async (setting: WalkerOSMapping.Value | false) =>
    setting === false
      ? undefined
      : getMappingValue(event, setting, { collector });

  // Extract Settings guided helpers
  const userDataMapped = userData
    ? await getMappingValue(event, { map: userData }, { collector })
    : {};
  const userIdMapped =
    userId !== undefined
      ? await resolveSetting(userId)
      : googleAnalytics &&
          !named('userId') &&
          isString(event.user.id) &&
          !isBlank(event.user.id)
        ? event.user.id
        : undefined;
  const clientIdMapped =
    clientId !== undefined ? await resolveSetting(clientId) : undefined;
  const sessionId =
    googleAnalytics &&
    isString(event.user.session) &&
    !isBlank(event.user.session)
      ? String(await toGoogleSessionId(event.user.session))
      : undefined;
  const appInstanceIdMapped = appInstanceId
    ? await getMappingValue(event, appInstanceId, { collector })
    : undefined;
  const sessionAttributesMapped = sessionAttributes
    ? await getMappingValue(event, sessionAttributes, { collector })
    : undefined;

  // Ad consent per event from the consent mode map; Data Manager takes only
  // the two ad signals of it.
  const consentMap =
    como === false
      ? undefined
      : typeof como === 'object'
        ? como
        : DEFAULT_CONSENT_MODE_MAPPING;
  const consentModes = consentMap
    ? resolveConsentMode(consentMap, event.consent ?? {})
    : {};

  // Client IP and user agent: filled by default only for Google Ads, where
  // they count as an identifier. For Google Analytics they stay home unless
  // set or mapped, privacy first. A mapped value wins.
  const root = createMappingRoot(ingest, event);
  const clientIp = await resolveClient(
    ip,
    googleAds ? DEFAULT_IP : undefined,
    root,
    collector,
  );
  const clientUserAgent = await resolveClient(
    userAgent,
    googleAds ? DEFAULT_USER_AGENT : undefined,
    root,
    collector,
  );

  // Build Settings helpers object
  const settingsHelpers: Record<string, unknown> = {};
  if (clientIp !== undefined) settingsHelpers.ipAddress = clientIp;
  if (clientUserAgent !== undefined)
    settingsHelpers.userAgent = clientUserAgent;
  if (isObject(userDataMapped)) {
    Object.assign(settingsHelpers, userDataMapped);
  }
  if (userIdMapped !== undefined) settingsHelpers.userId = userIdMapped;
  if (clientIdMapped !== undefined) settingsHelpers.clientId = clientIdMapped;
  if (appInstanceIdMapped !== undefined)
    settingsHelpers.appInstanceId = appInstanceIdMapped;
  if (sessionAttributesMapped !== undefined)
    settingsHelpers.sessionAttributes = sessionAttributesMapped;
  if (location)
    settingsHelpers.location = await getMappingValue(
      root,
      { map: location },
      { collector },
    );
  if (consentModes.ad_user_data)
    settingsHelpers.adUserData = consentModes.ad_user_data === 'granted';
  if (consentModes.ad_personalization)
    settingsHelpers.adPersonalization =
      consentModes.ad_personalization === 'granted';

  // Get mapped data from destination config and event mapping
  const configData = validatedConfig.data
    ? await getMappingValue(event, validatedConfig.data, { collector })
    : {};
  const eventData =
    mappedData({ config, rule, data, collector, logger, id }, { object: true })
      .data ?? {};

  // Merge: Settings helpers < config.data < event mapping data
  const finalData = {
    ...settingsHelpers,
    ...(isObject(configData) ? configData : {}),
    ...eventData,
  };

  // Google Analytics defaults sit under the mapped values.
  if (googleAnalytics) {
    if (isBlank(finalData.eventName))
      finalData.eventName = rule?.name ?? normalizeEventName(event.name);

    // Google refuses a client ID next to an app instance ID.
    if (
      clientId === undefined &&
      !named('clientId') &&
      isBlank(finalData.clientId) &&
      isBlank(finalData.appInstanceId) &&
      isString(event.user.device) &&
      !isBlank(event.user.device)
    )
      finalData.clientId = await toGoogleClientId(event.user.device);

    // A params or device key the mapping names keeps its default's place but
    // no value; a blank value is not sent.
    const unnamed = (parent: string, defaults: Record<string, unknown>) =>
      Object.fromEntries(
        Object.entries(defaults).map(([key, value]) => [
          key,
          named(parent, key) ? undefined : value,
        ]),
      );

    const { params, device } = finalData;
    const { url, referrer } = event.source;
    if (isBlank(params) || isObject(params))
      finalData.params = {
        ...unnamed('params', {
          session_id: sessionId,
          page_location: isString(url) && !isBlank(url) ? url : undefined,
          page_referrer:
            isString(referrer) && !isBlank(referrer) ? referrer : undefined,
        }),
        ...(isObject(params) ? params : {}),
      };

    const screen = /^(\d+)x(\d+)$/.exec(event.user.screenSize ?? '');
    if (screen && (isBlank(device) || isObject(device)))
      finalData.device = {
        ...unnamed('device', {
          screenWidth: Number(screen[1]),
          screenHeight: Number(screen[2]),
        }),
        ...(isObject(device) ? device : {}),
      };
  }

  // Format event for Data Manager API
  const dropped: string[] = [];
  const warned: string[] = [];
  const dataManagerEvent = await formatEvent(
    event,
    finalData,
    dropped,
    warned,
    doNotHash,
  );

  if (googleAnalytics)
    dataManagerEvent.cartData?.items.forEach((item, index) => {
      const missing = GA4_ITEM_KEYS.filter((key) => item[key] === undefined);
      if (missing.length)
        warned.push(`cartData.items[${index}] (missing ${missing.join(', ')})`);
    });

  // One line per push names each value not sent and why, never the value.
  // Its own code keeps the collector's `mapping` failure lines for this
  // step out of its rate limit: a delivered event never hides a lost one.
  if (dropped.length)
    reportCause(
      collector,
      logger,
      { step: stepId('destination', id), code: 'not-sent' },
      'Data Manager did not send some mapped values',
      { event: event.name, error: dropped.join(', ') },
    );

  // Apply event source from settings (required)
  if (!dataManagerEvent.eventSource) {
    dataManagerEvent.eventSource = eventSource;
  }

  // Google Ads deduplicates on the transaction ID, so a Google Ads entry
  // never goes without one; an invented ID would count the event twice.
  if (googleAds && !dataManagerEvent.transactionId) {
    throw new StepError(
      'transactionId is required for a Google Ads destination: map the order ID your Google tag sends, or the event id for a conversion only the server reports',
      { code: 'missing-input' },
    );
  }

  if (googleAnalytics && !dataManagerEvent.eventName) {
    throw new StepError('eventName is required for GA4 destinations', {
      code: 'missing-input',
    });
  }

  if (
    googleAnalytics &&
    dataManagerEvent.eventSource === 'WEB' &&
    !dataManagerEvent.clientId
  )
    throw new StepError(
      'Data Manager needs a client ID for a Google Analytics web event: map clientId, or leave it unset and set user.device',
      { code: 'missing-input' },
    );

  // Build API request. Encoding is pinned to HEX because all hashing in this
  // destination (email/phone/name) emits lowercase hex SHA-256 digests; mixing
  // BASE64 here would silently produce mismatched identifiers.
  const requestBody: IngestEventsRequest = {
    events: [dataManagerEvent],
    destinations,
    encoding: 'HEX',
  };

  if (validateOnly) {
    requestBody.validateOnly = true;
  }

  const authClient = env?.authClient;
  if (!authClient) {
    throw new StepError(
      'Auth client not initialized. Ensure init() was called successfully.',
      { code: 'not-ready' },
    );
  }

  // The auth error stays on `cause`; the message names only the step.
  let headers: Record<string, string>;
  try {
    headers = await getAuthHeaders(authClient);
  } catch (error) {
    throw new StepError('Data Manager authentication failed', {
      code: 'transport',
      cause: error,
    });
  }

  const sendServerFn = env?.sendServer || sendServer;
  const endpoint = `${url}/events:ingest`;

  // Sent as configured: Google decides what a crossed limit costs.
  if (warned.length)
    logger.warn(`Google limits crossed: ${warned.join(', ')}`, {
      event: event.name,
    });

  logger.debug('Sending to Data Manager API', {
    endpoint,
    eventCount: requestBody.events.length,
    destinations: destinations.length,
    validateOnly,
  });

  let response: SendResponse;
  try {
    response = await sendServerFn(endpoint, JSON.stringify(requestBody), {
      headers,
      timeout: resolveDestinationTimeout(config.timeout),
    });
  } catch (error) {
    // An injected sendServer can throw anything: its message, which may echo
    // what was sent, stays on `cause`.
    if (!(error instanceof StepError))
      throw new StepError('Data Manager request failed', {
        code: 'transport',
        cause: error,
      });
    // sendServer's network error or timeout passes unchanged. A refusal
    // names Google's status, reason and field; its body stays on the error.
    if (error.status === undefined) throw error;
    const { status, body } = error;
    throw new StepError(refusalMessage(status, body), {
      code: 'transport',
      status,
      body,
      // ABORTED is a conflict a redelivery resolves, though its status is 409.
      ...(rpcStatusOf(body) === 'ABORTED' ? { retryable: true } : {}),
    });
  }

  // An empty 2xx body is an accepted request without an answer.
  const answer = response.data === '' ? {} : response.data;
  if (!isObject(answer)) {
    // Google answered 2xx: a retry would send events it already accepted.
    throw new StepError('Data Manager answered with an unreadable body', {
      code: 'transport',
      retryable: false,
      body: answer,
    });
  }

  const requestId =
    typeof answer.requestId === 'string' ? answer.requestId : undefined;
  logger.debug('API response', { requestId });

  // The event counts as delivered; the line names what Google dropped.
  const warnings = fieldWarningsOf(answer);
  if (warnings.length)
    reportCause(
      collector,
      logger,
      { step: stepId('destination', id), code: 'field-warning' },
      'Google accepted the event and dropped fields',
      { event: event.name, error: warnings.join(', ') },
    );

  return requestId !== undefined ? { requestId } : undefined;
}

/**
 * Whether a mapping's `map` names the key path, one `map` per level; a
 * fallback list names what any of its values names.
 */
function mapsKey(data: unknown, path: string[]): boolean {
  if (isArray(data)) return data.some((value) => mapsKey(value, path));
  const [key, ...rest] = path;
  if (!isObject(data) || !isObject(data.map) || !Object.hasOwn(data.map, key))
    return false;
  return rest.length === 0 || mapsKey(data.map[key], rest);
}

// Google Analytics requires both on every item.
const GA4_ITEM_KEYS = ['itemId', 'quantity'] as const;

const DEFAULT_IP: WalkerOSMapping.Value = ['ingest.ip', 'event.user.ip'];
const DEFAULT_USER_AGENT: WalkerOSMapping.Value = [
  'ingest.userAgent',
  'event.user.userAgent',
];

/**
 * A client IP or user agent setting resolved to a non-empty string. Without
 * a setting the fallback applies; without a fallback nothing is filled.
 */
async function resolveClient(
  setting: WalkerOSMapping.Value | false | undefined,
  fallback: WalkerOSMapping.Value | undefined,
  root: WalkerOSMapping.Root,
  collector: Collector.Instance,
): Promise<string | undefined> {
  if (setting === false) return undefined;
  const value = setting ?? fallback;
  if (value === undefined) return undefined;
  const resolved = await getMappingValue(root, value, { collector });
  return typeof resolved === 'string' && resolved !== '' ? resolved : undefined;
}
