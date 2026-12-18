import type {
  ConversionEvent,
  ConversionsRequest,
  Env,
  Identifier,
  Mapping,
  PushFn,
  Settings,
} from './types';
import type { Collector, Mapping as WalkerOSMapping } from '@walkeros/core';
import {
  createMappingRoot,
  getMappingValue,
  isArray,
  isNumber,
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
import OAuth from 'oauth-1.0a';
import crypto from 'crypto';
import { clear, normalizers, oneValue } from './hash';

function normalizeString(value: unknown): string | undefined {
  if (isString(value) && value.length > 0) return value;
  if (isArray(value) && isString(value[0]) && value[0].length > 0)
    return value[0];
  return undefined;
}

// A silent rule has no twitter call of its own: nothing to send.
export const push: PushFn = async function (event, context) {
  if (!context.rule?.silent) await send(event, context);
};

const send: PushFn = async function (event, context) {
  const { config, rule, ingest, env, logger, collector, id } = context;
  const {
    pixelId,
    eventId: defaultEventId,
    consumerKey,
    consumerSecret,
    accessToken,
    accessTokenSecret,
    apiVersion = '12',
    doNotHash,
    url = 'https://ads-api.x.com/',
    user_data,
    ip,
    userAgent: userAgentSetting,
  } = config.settings ?? {};

  // init() validates these; a destination that skipped it is not ready.
  if (
    !pixelId ||
    !defaultEventId ||
    !consumerKey ||
    !consumerSecret ||
    !accessToken ||
    !accessTokenSecret
  )
    throw new StepError('Config settings missing, init() not run', {
      code: 'not-ready',
    });

  // Resolve user data from settings-level mapping
  const userDataCustom = user_data
    ? await getMappingValue(event, { map: user_data }, { collector })
    : {};

  const { data: eventData = {} } = mappedData(context, { object: true });
  // Client IP and user agent auto-fill, overridden by any mapped value
  const root = createMappingRoot(ingest, event);
  const clientIp = await resolveClient(ip, DEFAULT_IP, root, collector);
  const clientUserAgent = await resolveClient(
    userAgentSetting,
    DEFAULT_USER_AGENT,
    root,
    collector,
  );

  const userData: Record<string, unknown> = {
    ...(clientIp !== undefined ? { ip_address: clientIp } : {}),
    ...(clientUserAgent !== undefined ? { user_agent: clientUserAgent } : {}),
    ...(isObject(userDataCustom) ? userDataCustom : {}),
    // config.data, then the rule's, as the collector layered them
    ...(isObject(eventData.user_data) ? eventData.user_data : {}),
  };

  // Build identifiers array (each is a single-key object)
  const identifiers: Identifier[] = [];

  // A mapped email or phone wins over event.user
  const {
    userData: hashed,
    dropped,
    unknown,
  } = await hashUserData(
    {
      ...userData,
      email: userData.email ?? event.user.email,
      phone: userData.phone ?? event.user.phone,
    },
    normalizers,
    doNotHash,
    oneValue,
    clear,
  );
  const leftOut = leftOutMessage('X', { unknown, dropped });
  if (leftOut)
    reportCause(
      collector,
      logger,
      { step: stepId('destination', id), code: 'not-sent' },
      leftOut,
      { event: event.name },
    );
  if (isString(hashed.email)) identifiers.push({ hashed_email: hashed.email });
  if (isString(hashed.phone))
    identifiers.push({ hashed_phone_number: hashed.phone });

  // twclid (pass-through, handles context tuple [value, order])
  const twclid = normalizeString(hashed.twclid);
  if (twclid) {
    identifiers.push({ twclid });
  }

  // ip_address (pass-through, secondary)
  const ipAddress = normalizeString(hashed.ip_address);
  if (ipAddress) {
    identifiers.push({ ip_address: ipAddress });
  }

  // user_agent (pass-through, secondary)
  const userAgent = normalizeString(hashed.user_agent);
  if (userAgent) {
    identifiers.push({ user_agent: userAgent });
  }

  // An event without a primary identifier cannot be matched by X
  const hasPrimary = identifiers.some(
    (id) =>
      'twclid' in id || 'hashed_email' in id || 'hashed_phone_number' in id,
  );
  if (!hasPrimary)
    throw new StepError('No primary identifier to send the event with', {
      code: 'missing-input',
    });

  // Resolve per-event mapping settings
  const mappingSettings = (rule?.settings || {}) as Mapping;
  const eventIdResolved = mappingSettings.eventId
    ? await getMappingValue(event, mappingSettings.eventId, { collector })
    : undefined;
  const valueResolved =
    mappingSettings.value !== undefined
      ? await getMappingValue(event, mappingSettings.value, { collector })
      : undefined;
  const numberItemsResolved =
    mappingSettings.number_items !== undefined
      ? await getMappingValue(event, mappingSettings.number_items, {
          collector,
        })
      : undefined;
  const descriptionResolved =
    mappingSettings.description !== undefined
      ? await getMappingValue(event, mappingSettings.description, {
          collector,
        })
      : undefined;

  const resolvedEventId = isString(eventIdResolved)
    ? eventIdResolved
    : defaultEventId;

  // Construct conversion
  const conversion: ConversionEvent = {
    conversion_time: new Date(event.timestamp).toISOString(),
    event_id: resolvedEventId,
    identifiers,
    conversion_id: event.id,
  };

  if (valueResolved !== undefined && valueResolved !== null) {
    conversion.value = String(valueResolved);
  }

  if (isNumber(numberItemsResolved)) {
    conversion.number_items = numberItemsResolved;
  }

  if (isString(descriptionResolved) && descriptionResolved.length > 0) {
    conversion.description = descriptionResolved;
  }

  const body: ConversionsRequest = {
    conversions: [conversion],
  };

  const endpoint = `${url}${apiVersion}/measurement/conversions/${pixelId}`;

  // Generate OAuth 1.0a header (stateless, safe to create per-request)
  const oauth = new OAuth({
    consumer: { key: consumerKey, secret: consumerSecret },
    signature_method: 'HMAC-SHA1',
    hash_function(baseString: string, key: string) {
      return crypto.createHmac('sha1', key).update(baseString).digest('base64');
    },
  });

  const authHeader = oauth.toHeader(
    oauth.authorize(
      { url: endpoint, method: 'POST' },
      { key: accessToken, secret: accessTokenSecret },
    ),
  );

  logger.debug('Calling X Conversions API', {
    endpoint,
    method: 'POST',
    event_id: resolvedEventId,
    conversion_id: event.id,
  });

  const sendServerFn = (env as Env)?.sendServer || sendServer;
  await sendServerFn(endpoint, JSON.stringify(body), {
    headers: {
      Authorization: authHeader.Authorization,
      'Content-Type': 'application/json',
    },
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
