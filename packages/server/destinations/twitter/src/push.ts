import type {
  ConversionEvent,
  ConversionsRequest,
  Env,
  Identifier,
  PushFn,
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
  mapsKey,
  sendServer,
  withoutRemovedKeys,
} from '@walkeros/server-core';
import OAuth from 'oauth-1.0a';
import crypto from 'crypto';
import { clear, normalizers, oneValue, type UserDataKey } from './hash';

function normalizeString(value: unknown): string | undefined {
  if (isString(value) && value.length > 0) return value;
  if (isArray(value) && isString(value[0]) && value[0].length > 0)
    return value[0];
  return undefined;
}

export const push: PushFn = async function (event, context) {
  const { rule, logger } = context;
  // X takes no event name: an event no rule maps would count as the default
  // conversion.
  if (!rule)
    logger.debug('Event without a mapping rule not sent', {
      event: event.name,
    });
  // A silent rule has no twitter call of its own: nothing to send.
  else if (!rule.silent) await send(event, context);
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

  // A key a mapping names gets no default, so a consent gate or condition there
  // that drops the value stays in force.
  const mappings = [
    { map: { user_data: { map: user_data } } },
    config.data,
    rule?.data,
  ];
  const named = (key: UserDataKey) => mapsKey(mappings, ['user_data', key]);
  const userDataCustom = await getMappingValue(
    event,
    {
      map: {
        ...(named('email') ? {} : { email: 'user.email' }),
        ...(named('phone') ? {} : { phone: 'user.phone' }),
        ...user_data,
      },
    },
    { collector },
  );

  const { data: eventData = {} } = mappedData(context, { object: true });
  // Client IP and user agent auto-fill, overridden by any mapped value
  const root = createMappingRoot(ingest, event);
  const clientIp = await resolveClient(
    ip,
    named('ip_address') ? undefined : DEFAULT_IP,
    root,
    collector,
  );
  const clientUserAgent = await resolveClient(
    userAgentSetting,
    named('user_agent') ? undefined : DEFAULT_USER_AGENT,
    root,
    collector,
  );

  const userData: Record<string, unknown> = {
    ...withoutRemovedKeys(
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
    // config.data, then the rule's, as the collector layered them
    ...(isObject(eventData.user_data) ? eventData.user_data : {}),
  };

  const {
    userData: hashed,
    dropped,
    unknown,
  } = await hashUserData(userData, normalizers, doNotHash, oneValue, clear);

  // The conversion's fields: mapped data under X's own names, then the rule's
  // settings
  const fields: Record<string, unknown> = {};
  const otherKeys: string[] = [];
  for (const [key, value] of Object.entries(eventData)) {
    if (key === 'user_data') continue;
    if (Object.hasOwn(FIELDS, key)) fields[key] = value;
    else otherKeys.push(key);
  }
  const mappingSettings = rule?.settings ?? {};
  for (const [setting, key] of RULE_SETTINGS) {
    if (mappingSettings[setting] === undefined) continue;
    const value = await getMappingValue(event, mappingSettings[setting], {
      collector,
    });
    if (value !== undefined) fields[key] = value;
  }
  if (isNumber(fields.value)) fields.value = String(fields.value);

  // One line per push: the cause log keeps one line per step and code.
  const leftOut = [leftOutMessage('X', { unknown, dropped })];
  if (otherKeys.length)
    leftOut.push(
      `X conversion keys ${otherKeys.join(', ')} left out: X takes ${Object.keys(FIELDS).join(', ')}, and identity under user_data`,
    );
  if (leftOut.some(isString))
    reportCause(
      collector,
      logger,
      { step: stepId('destination', id), code: 'not-sent' },
      leftOut.filter(isString).join('. '),
      { event: event.name },
    );

  // Build identifiers array (each is a single-key object)
  const identifiers: Identifier[] = [];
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

  const offForm = Object.keys(fields).filter(
    (key) => !FIELDS[key](fields[key]),
  );
  // The rule names a conversion event, and this event goes out as the default
  if (mappingSettings.eventId !== undefined && fields.event_id === undefined)
    offForm.push('eventId');
  if (offForm.length)
    reportCause(
      collector,
      logger,
      { step: stepId('destination', id), code: 'mapping' },
      `X conversion fields not in the form X documents: ${offForm.join(', ')}`,
      { event: event.name },
      'warn',
    );

  // Construct conversion
  const conversion: ConversionEvent = {
    conversion_time: new Date(event.timestamp).toISOString(),
    event_id: defaultEventId,
    identifiers,
    conversion_id: event.id,
    ...fields,
  };

  const body: ConversionsRequest = {
    conversions: [conversion],
  };

  const endpoint = `${url}${apiVersion}/measurement/conversions/${pixelId}`;

  // Generate OAuth 1.0a header (stateless, safe to create per-request); an
  // env can pin the nonce and time, so a simulated request is reproducible
  const oauth = new OAuth({
    consumer: { key: consumerKey, secret: consumerSecret },
    signature_method: 'HMAC-SHA1',
    hash_function(baseString: string, key: string) {
      return crypto.createHmac('sha1', key).update(baseString).digest('base64');
    },
  });
  Object.assign(oauth, env?.oauth);

  const authHeader = oauth.toHeader(
    oauth.authorize(
      { url: endpoint, method: 'POST' },
      { key: accessToken, secret: accessTokenSecret },
    ),
  );

  logger.debug('Calling X Conversions API', {
    endpoint,
    method: 'POST',
    event_id: conversion.event_id,
    conversion_id: conversion.conversion_id,
  });

  const sendServerFn = (env as Env)?.sendServer || sendServer;
  const response = await sendServerFn(endpoint, JSON.stringify(body), {
    headers: {
      Authorization: authHeader.Authorization,
      'Content-Type': 'application/json',
    },
    timeout: config.timeout,
  });

  // X can answer 200 without having processed the conversion.
  const { data: answer } = response;
  if (
    isObject(answer) &&
    isObject(answer.data) &&
    answer.data.conversions_processed === 0
  )
    throw new StepError('X Conversions API processed no conversion', {
      code: 'transport',
      retryable: false,
      body: answer,
    });
};

const isText = (value: unknown) => isString(value) && value.trim() !== '';

/**
 * The fields X documents for a conversion besides its identifiers, each with
 * the form it documents. A value in another form is sent as mapped.
 * https://docs.x.com/x-ads-api/measurement/web-conversions
 * https://docs.x.com/x-ads-api/measurement/gtm-server-side
 */
const FIELDS: Record<string, (value: unknown) => boolean> = {
  conversion_time: (value) => isString(value) && !isNaN(Date.parse(value)),
  event_id: isText,
  conversion_id: isText,
  value: (value) => isText(value) && Number.isFinite(Number(value)),
  price_currency: (value) => isString(value) && /^[A-Z]{3}$/.test(value),
  number_items: Number.isInteger,
  description: isText,
  contents: (value) => isArray(value) && value.every(isObject),
  event_source_url: isText,
};

/** The rule settings and the conversion field each one sets. */
const RULE_SETTINGS = [
  ['eventId', 'event_id'],
  ['value', 'value'],
  ['currency', 'price_currency'],
  ['number_items', 'number_items'],
  ['description', 'description'],
] as const;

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
