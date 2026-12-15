import type { ConsentValue, PushFn, RequestBody, Settings } from './types';
import type { WalkerOS } from '@walkeros/core';
import type { ConsentModeValue } from '@walkeros/transformer-ga4';
import { isObject, reportCause, StepError, stepId } from '@walkeros/core';
import { sendServer } from '@walkeros/server-core';
import {
  DEFAULT_CONSENT_MODE_MAPPING,
  normalizeEventName,
  resolveConsentMode,
  toGoogleClientId,
  toGoogleSessionId,
} from '@walkeros/transformer-ga4';
import { limitsCrossed } from './limits';

const HOSTS = {
  eu: 'https://region1.google-analytics.com',
  global: 'https://www.google-analytics.com',
};
const ENFORCE = 'ENFORCE_RECOMMENDATIONS';
const READ_KEYS = ['client_id', 'user_id', 'session_id', 'params'];
const CONSENT_VALUE: Record<ConsentModeValue, ConsentValue> = {
  granted: 'GRANTED',
  denied: 'DENIED',
};

const resolves = (value: unknown): boolean =>
  value !== undefined && value !== null && value !== '';

const filled = (value: unknown): value is string =>
  typeof value === 'string' && value !== '';

async function clientId(
  event: WalkerOS.Event,
  data: Record<string, unknown>,
): Promise<unknown> {
  if (resolves(data.client_id)) return data.client_id;
  if (filled(event.user.device)) return toGoogleClientId(event.user.device);
  throw new StepError(
    'GA4 needs a client ID: user.device and the mapped client_id resolved to nothing',
    { code: 'missing-input', retryable: false },
  );
}

async function sessionId(
  event: WalkerOS.Event,
  data: Record<string, unknown>,
  params: Record<string, unknown>,
): Promise<unknown> {
  if (resolves(data.session_id)) return data.session_id;
  if (resolves(params.session_id)) return params.session_id;
  if (filled(event.user.session)) return toGoogleSessionId(event.user.session);
  return undefined;
}

function adConsent(
  event: WalkerOS.Event,
  como: Settings['como'],
): RequestBody['consent'] {
  const map =
    como === false
      ? undefined
      : typeof como === 'object'
        ? como
        : DEFAULT_CONSENT_MODE_MAPPING;
  if (!map) return undefined;
  const modes = resolveConsentMode(map, event.consent ?? {});
  const consent: RequestBody['consent'] = {};
  if (modes.ad_user_data)
    consent.ad_user_data = CONSENT_VALUE[modes.ad_user_data];
  if (modes.ad_personalization)
    consent.ad_personalization = CONSENT_VALUE[modes.ad_personalization];
  return Object.keys(consent).length ? consent : undefined;
}

export async function buildBody(
  event: WalkerOS.Event,
  data: Record<string, unknown>,
  name: string,
  { como, validateOnly }: Partial<Settings> = {},
): Promise<RequestBody> {
  const client_id = await clientId(event, data);
  const mapped = isObject(data.params) ? data.params : {};
  const session_id = await sessionId(event, data, mapped);
  const params: Record<string, unknown> = {
    ...mapped,
    ...(session_id === undefined ? {} : { session_id }),
  };

  const consent = adConsent(event, como);
  const user_id = resolves(data.user_id)
    ? data.user_id
    : filled(event.user.id)
      ? event.user.id
      : undefined;

  return {
    client_id,
    ...(user_id === undefined ? {} : { user_id }),
    timestamp_micros: Math.round(Number(event.timestamp)) * 1000,
    ...(consent ? { consent } : {}),
    events: [{ name, params }],
    ...(validateOnly ? { validation_behavior: ENFORCE } : {}),
  };
}

/** The mapped values the body cannot carry, named by key, never by value. */
function notSent(data: unknown): string[] {
  if (data === undefined) return [];
  if (!isObject(data)) return ['data (not an object)'];
  return Object.entries(data).flatMap(([key, value]) =>
    !READ_KEYS.includes(key)
      ? [`data.${key} (not a key this destination sends)`]
      : key === 'params' && value !== undefined && !isObject(value)
        ? ['params (not an object)']
        : [],
  );
}

/** The validation server lists what it refuses; an empty list is valid. */
function checkValidation(data: unknown): void {
  const messages = isObject(data) ? data.validationMessages : undefined;
  if (!Array.isArray(messages))
    throw new StepError('GA4 validation answered without validationMessages', {
      code: 'transport',
      retryable: false,
    });
  if (!messages.length) return;
  // Code and field path only: a description may quote the sent value.
  const refusals = messages.map((message: unknown) =>
    isObject(message)
      ? `${String(message.validationCode)} ${String(message.fieldPath)}`
      : 'unreadable',
  );
  throw new StepError(
    `GA4 validation refused the event: ${refusals.join(', ')}`,
    { code: 'validation', retryable: false },
  );
}

// A silent rule has no GA4 call of its own: nothing to send.
export const push: PushFn = async function (event, context) {
  if (!context.rule?.silent) await send(event, context);
};

const send: PushFn = async function (
  event,
  { collector, config, data, env, id, logger, rule },
) {
  const {
    measurementId,
    apiSecret,
    region = 'eu',
    validateOnly,
  } = config.settings ?? {};
  if (!measurementId || !apiSecret)
    throw new StepError('GA4 settings missing, init() not run', {
      code: 'not-ready',
    });

  const name = rule?.name || normalizeEventName(event.name);
  const body = await buildBody(
    event,
    isObject(data) ? data : {},
    name,
    config.settings,
  );
  const dropped = notSent(data);
  if (dropped.length)
    reportCause(
      collector,
      logger,
      { step: stepId('destination', id), code: 'not-sent' },
      'GA4 did not send some mapped values',
      { event: event.name, error: dropped.join(', ') },
    );
  const crossed = limitsCrossed(body, Number(event.timestamp), Date.now());
  if (crossed.length)
    logger.warn(`GA4 limits crossed: ${crossed.join(', ')}`, {
      event: event.name,
    });
  const path = validateOnly ? '/debug/mp/collect' : '/mp/collect';
  const endpoint = `${HOSTS[region]}${path}?measurement_id=${encodeURIComponent(measurementId)}&api_secret=${encodeURIComponent(apiSecret)}`;

  logger.debug('Calling GA4 Measurement Protocol', {
    name: body.events[0].name,
    eventId: event.id,
  });

  const sendServerFn = env?.sendServer || sendServer;
  const answer = await sendServerFn(endpoint, JSON.stringify(body), {
    headers: { 'Content-Type': 'application/json' },
    timeout: config.timeout,
  });
  if (validateOnly) checkValidation(answer.data);
};
