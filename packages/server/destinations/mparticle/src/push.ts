import type {
  Collector,
  WalkerOS,
  Mapping as WalkerOSMapping,
} from '@walkeros/core';
import {
  createMappingRoot,
  getMappingValue,
  isObject,
  isString,
  mappedData,
  reportCause,
  StepError,
  stepId,
} from '@walkeros/core';
import { getHashServer, sendServer } from '@walkeros/server-core';
import type {
  CustomEventType,
  Mapping,
  MParticleEvent,
  PushFn,
  Settings,
} from './types';
import {
  USER_IDENTITY_KEYS,
  buildAuthHeader,
  buildBatch,
  buildCommerceEvent,
  buildCustomEvent,
  buildEndpoint,
  buildScreenViewEvent,
} from './batch';

/** The identities when neither the settings nor the rule set userIdentities. */
const DEFAULT_IDENTITIES: WalkerOSMapping.Map = { customer_id: 'user.id' };

/** mParticle drops events older than this after its 202. */
const WINDOW = 30 * 24 * 60 * 60 * 1000;

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

// A silent rule has no mparticle call of its own: nothing to send.
export const push: PushFn = async function (event, context) {
  if (!context.rule?.silent) await send(event, context);
};

const send: PushFn = async function (
  event,
  { config, rule, data, env, logger, collector, id, ingest },
) {
  const {
    apiKey,
    apiSecret,
    pod = 'us1',
    environment = 'production',
    userIdentities: settingsIdentities,
    userAttributes: settingsUserAttributes,
    deviceId: deviceIdSetting,
    ip: ipSetting,
    sourceRequestId: sourceRequestIdSetting,
  } = config.settings ?? {};

  // init() validates these; a destination that skipped it is not ready.
  if (!apiKey || !apiSecret)
    throw new StepError('Config settings missing, init() not run', {
      code: 'not-ready',
    });

  const ruleSettings: Mapping = (rule?.settings || {}) as Mapping;
  const step = stepId('destination', id);

  const customAttributes =
    mappedData({ config, rule, data, collector, logger, id }, { object: true })
      .data ?? {};

  // Fields sent as mapped although outside mParticle's documented type.
  const warned: string[] = [];
  const unknown: string[] = [];
  const userIdentities = await resolveIdentities(
    event,
    settingsIdentities,
    ruleSettings.userIdentities,
    collector,
    unknown,
    warned,
  );
  if (unknown.length)
    reportCause(
      collector,
      logger,
      { step, code: 'not-sent' },
      `mParticle user identities dropped, not in its identity table: ${unknown.join(', ')}`,
      { event: event.name },
    );

  const userAttributes = await resolveUserAttributes(
    event,
    settingsUserAttributes,
    ruleSettings.userAttributes,
    collector,
  );

  const deviceId = await resolveDeviceId(
    event,
    deviceIdSetting,
    collector,
    warned,
  );

  const ip = ipSetting
    ? asMapped(
        'ip',
        await getMappingValue(createMappingRoot(ingest, event), ipSetting, {
          collector,
        }),
        warned,
      )
    : undefined;

  const sourceRequestId =
    (sourceRequestIdSetting
      ? asMapped(
          'sourceRequestId',
          await getMappingValue(event, sourceRequestIdSetting, { collector }),
          warned,
        )
      : undefined) ??
    (event.id || undefined);

  const eventName = rule?.name || event.name;
  const timestamp = event.timestamp || Date.now();
  const sourceMessageId = event.id || undefined;
  const eventType = ruleSettings.eventType || 'custom_event';

  let mpEvent: MParticleEvent;
  if (eventType === 'screen_view') {
    const screenName = ruleSettings.screenName
      ? asMapped(
          'screenName',
          await getMappingValue(event, ruleSettings.screenName, { collector }),
          warned,
        )
      : undefined;
    mpEvent = buildScreenViewEvent(
      screenName ?? eventName,
      customAttributes,
      timestamp,
      sourceMessageId,
    );
  } else if (eventType === 'commerce_event') {
    const commerce = ruleSettings.commerce
      ? await getMappingValue(event, ruleSettings.commerce, { collector })
      : undefined;
    if (commerce !== undefined && commerce !== null && !isObject(commerce))
      throw notAnObject('commerce');
    mpEvent = buildCommerceEvent(
      isObject(commerce) ? commerce : undefined,
      customAttributes,
      timestamp,
      sourceMessageId,
    );
  } else {
    const customEventType: CustomEventType =
      ruleSettings.customEventType || 'other';
    mpEvent = buildCustomEvent(
      eventName,
      customEventType,
      customAttributes,
      timestamp,
      sourceMessageId,
    );
  }

  if (warned.length)
    reportCause(
      collector,
      logger,
      { step, code: 'mapping' },
      'mParticle got mapped values outside its documented type',
      { event: event.name, error: warned.join(', ') },
      'warn',
    );

  if (Date.now() - timestamp > WINDOW)
    reportCause(
      collector,
      logger,
      { step, code: 'outside-window' },
      'mParticle drops events older than 30 days',
      { event: event.name },
      'warn',
    );

  const batch = buildBatch(
    [mpEvent],
    userIdentities,
    userAttributes,
    environment,
    { deviceId, ip, sourceRequestId },
  );

  const endpoint = buildEndpoint(pod);
  const authHeader = buildAuthHeader(apiKey, apiSecret);

  logger.debug('Calling mParticle Events API', {
    endpoint,
    method: 'POST',
    eventType: mpEvent.event_type,
    eventName,
    eventId: event.id,
  });

  const sendServerFn = env?.sendServer || sendServer;
  await sendServerFn(endpoint, JSON.stringify(batch), {
    headers: {
      Authorization: authHeader,
      'Content-Type': 'application/json',
    },
    timeout: config.timeout,
  });
};

/**
 * The identities the rule's and the settings' mappings resolve to, the rule's
 * winning, or the default when both are unset. A key mParticle does not
 * define is left out and added to unknown.
 */
async function resolveIdentities(
  event: WalkerOS.Event,
  settingsIdentities: WalkerOSMapping.Map | undefined,
  ruleIdentities: WalkerOSMapping.Map | undefined,
  collector: Collector.Instance,
  unknown: string[],
  warned: string[],
): Promise<Record<string, unknown> | undefined> {
  const merged: WalkerOSMapping.Map =
    settingsIdentities === undefined && ruleIdentities === undefined
      ? DEFAULT_IDENTITIES
      : {
          ...(isObject(settingsIdentities) ? settingsIdentities : {}),
          ...(isObject(ruleIdentities) ? ruleIdentities : {}),
        };
  const known: readonly string[] = USER_IDENTITY_KEYS;
  const keys = Object.keys(merged).filter((key) => {
    if (known.includes(key)) return true;
    unknown.push(key);
    return false;
  });
  if (keys.length === 0) return undefined;

  const out: Record<string, unknown> = {};
  for (const key of keys) {
    const value = asMapped(
      `userIdentities.${key}`,
      await getMappingValue(event, merged[key], { collector }),
      warned,
    );
    if (value !== undefined) out[key] = value;
  }
  return Object.keys(out).length > 0 ? out : undefined;
}

/**
 * mp_deviceid: by default user.device as a UUID; a mapped value as resolved,
 * warned when it is no UUID; false sends none.
 */
async function resolveDeviceId(
  event: WalkerOS.Event,
  setting: WalkerOSMapping.Value | false | undefined,
  collector: Collector.Instance,
  warned: string[],
): Promise<unknown> {
  if (setting === false) return undefined;
  const value = await getMappingValue(event, setting ?? 'user.device', {
    collector,
  });
  if (value === undefined || value === null || value === '') return undefined;
  if (setting === undefined) return toDeviceUuid(String(value));
  if (!isString(value) || !UUID.test(value)) warned.push('deviceId');
  return value;
}

/** A UUID as it is, anything else as the first 32 hex of its sha256, 8-4-4-4-12. */
async function toDeviceUuid(value: string): Promise<string> {
  if (UUID.test(value)) return value;
  const hex = await getHashServer(value, 32);
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}

async function resolveUserAttributes(
  event: WalkerOS.Event,
  settingsAttributes: WalkerOSMapping.Value | undefined,
  ruleAttributes: WalkerOSMapping.Value | undefined,
  collector: Collector.Instance,
): Promise<Record<string, unknown> | undefined> {
  const settingsResolved = settingsAttributes
    ? await getMappingValue(event, settingsAttributes, { collector })
    : undefined;
  const ruleResolved = ruleAttributes
    ? await getMappingValue(event, ruleAttributes, { collector })
    : undefined;

  const merged: Record<string, unknown> = {};
  for (const resolved of [settingsResolved, ruleResolved]) {
    if (resolved === undefined || resolved === null) continue;
    if (!isObject(resolved)) throw notAnObject('userAttributes');
    Object.assign(merged, resolved);
  }
  return Object.keys(merged).length > 0 ? merged : undefined;
}

/** A resolved value as it is; undefined, null and '' send nothing, a non-string is warned. */
function asMapped(field: string, value: unknown, warned: string[]): unknown {
  if (value === undefined || value === null || value === '') return undefined;
  if (!isString(value)) warned.push(field);
  return value;
}

/** A mapped value mParticle needs as an object: no request can carry it. */
function notAnObject(field: string): StepError {
  return new StepError(
    `mParticle cannot send the event: ${field} is not an object`,
    {
      code: 'missing-input',
    },
  );
}
