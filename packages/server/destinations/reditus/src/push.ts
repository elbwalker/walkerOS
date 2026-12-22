import type { CallType, ConversionBody, PaymentBody, PushFn } from './types';
import {
  isObject,
  isString,
  reportCause,
  StepError,
  stepId,
} from '@walkeros/core';
import { sendServer } from '@walkeros/server-core';

const DEFAULT_URL = 'https://api.getreditus.com/api';

interface Call {
  path: string;
  body: ConversionBody | PaymentBody;
}

/**
 * A Reditus answer outside 2xx that is not a failure. It is told apart by
 * the body Reditus documents for it, never by the status alone: a wrong
 * `url` or a proxy answers the same status with another body.
 */
interface Accepted {
  type: CallType;
  status: number;
  matches: (body: unknown) => boolean;
  /** Why nothing new was recorded, for the log line. */
  skipped: string;
  /** Reported as a cause at warn: the same answer can hide a mapping mistake. */
  cause?: string;
}

/** The `details` of each entry of a `{ errors: [{ title, details }] }` body. */
function errorDetails(body: unknown): unknown[] {
  if (!isObject(body) || !Array.isArray(body.errors)) return [];
  return body.errors.map((entry: unknown) =>
    isObject(entry) ? entry.details : undefined,
  );
}

const ACCEPTED: Accepted[] = [
  {
    type: 'conversion',
    status: 409,
    matches: (body) =>
      isObject(body) && body.error === 'Referral already exists',
    skipped: 'referral already exists',
  },
  {
    type: 'payment',
    status: 400,
    matches: (body) =>
      errorDetails(body).some(
        (details) =>
          isObject(details) &&
          Array.isArray(details.idempotency_key) &&
          details.idempotency_key.includes('has already been taken'),
      ),
    skipped:
      'idempotency_key already taken (a resend, or a key mapped from a field that repeats)',
    cause: 'idempotency-key-taken',
  },
  {
    type: 'payment',
    status: 404,
    matches: (body) => errorDetails(body).includes('Referral not found'),
    skipped:
      'referral not found (a customer who was never referred, or uid or email mapped from the wrong field)',
    cause: 'not-referred',
  },
];

/** The accepted answer a failed request got, if it is one. */
function acceptedAnswer(type: CallType, error: unknown): Accepted | undefined {
  if (!(error instanceof StepError)) return undefined;
  const { status, body } = error;
  return ACCEPTED.find(
    (answer) =>
      answer.type === type && answer.status === status && answer.matches(body),
  );
}

/** Reditus' documented type of a field; one not listed is text. */
const TYPES: Record<string, [string, (value: unknown) => boolean]> = {
  interval: ['month or year', (value) => value === 'month' || value === 'year'],
  interval_count: ['an integer', Number.isInteger],
};

/**
 * A mapped field: text trimmed, nothing when blank, any other value as mapped.
 * One outside Reditus' documented type is named in `warned`.
 */
function fieldOf(
  data: Record<string, unknown>,
  key: string,
  warned: string[],
): unknown {
  const raw = data[key];
  const value = isString(raw) ? raw.trim() : raw;
  if (value === undefined || value === null || value === '') return undefined;
  const [type, valid] = TYPES[key] ?? ['text', isString];
  if (!valid(value)) warned.push(`${key} (not ${type})`);
  return value;
}

function inputError(message: string): StepError {
  return new StepError(message, { code: 'missing-input' });
}

function conversionCall(data: Record<string, unknown>, warned: string[]): Call {
  const body: ConversionBody = {
    affiliate_slug: fieldOf(data, 'affiliate_slug', warned),
    advocate_slug: fieldOf(data, 'advocate_slug', warned),
    email: fieldOf(data, 'email', warned),
    uid: fieldOf(data, 'uid', warned),
    gr_id: fieldOf(data, 'gr_id', warned),
  };
  if (body.email === undefined && body.uid === undefined)
    throw inputError('Reditus conversion needs email or uid');
  if (body.affiliate_slug === undefined && body.advocate_slug === undefined)
    throw inputError(
      'Reditus conversion needs affiliate_slug or advocate_slug',
    );
  return { path: '/v2/tracking/conversion', body };
}

function paymentCall(data: Record<string, unknown>, warned: string[]): Call {
  const { amount } = data;
  const referral_uid = fieldOf(data, 'uid', warned);
  const referral_email = fieldOf(data, 'email', warned);
  const idempotency_key = fieldOf(data, 'idempotency_key', warned);
  const currency = fieldOf(data, 'currency', warned);
  if (referral_uid === undefined && referral_email === undefined)
    throw inputError('Reditus payment needs uid or email');
  if (idempotency_key === undefined)
    throw inputError('Reditus payment needs idempotency_key');
  if (typeof amount !== 'number' || !Number.isInteger(amount) || amount <= 0)
    throw inputError(
      'Reditus payment needs amount as a positive integer in minor units',
    );
  if (currency === undefined)
    throw inputError('Reditus payment needs currency');
  const body: PaymentBody = {
    idempotency_key,
    amount,
    currency: isString(currency) ? currency.toLowerCase() : currency,
    referral_uid,
    referral_email,
    subscription_id: fieldOf(data, 'subscription_id', warned),
    interval: fieldOf(data, 'interval', warned),
    interval_count: fieldOf(data, 'interval_count', warned),
  };
  return { path: '/v1/payments', body };
}

// A silent rule has no Reditus call of its own: nothing to send.
export const push: PushFn = async function (event, context) {
  if (!context.rule?.silent) await send(event, context);
};

const send: PushFn = async function (
  event,
  { config, data, rule, env, logger, collector, id },
) {
  const {
    apiKey,
    type: defaultType,
    url = DEFAULT_URL,
  } = config.settings ?? {};
  if (!apiKey)
    throw new StepError('Reditus settings missing, init() not run', {
      code: 'not-ready',
    });

  // Reditus takes no event name: every event it gets is a conversion or payment.
  if (!rule) {
    logger.debug('Reditus skipped an event no rule maps', {
      event: event.name,
    });
    return;
  }

  const type: CallType = rule.settings?.type ?? defaultType ?? 'conversion';
  const mapped = isObject(data) ? data : {};
  const warned: string[] = [];
  const call =
    type === 'payment'
      ? paymentCall(mapped, warned)
      : conversionCall(mapped, warned);
  const step = stepId('destination', id);
  if (warned.length)
    reportCause(
      collector,
      logger,
      { step, code: 'mapping' },
      `Reditus sent as mapped: ${warned.join(', ')}`,
      { event: event.name },
      'warn',
    );
  const endpoint = `${url.replace(/\/$/, '')}${call.path}`;

  logger.debug('Calling Reditus API', {
    endpoint,
    method: 'POST',
    type,
    eventId: event.id,
  });

  const sendServerFn = env?.sendServer || sendServer;
  try {
    await sendServerFn(endpoint, JSON.stringify(call.body), {
      headers: {
        Authorization: `Bearer ${apiKey}`,
        'Content-Type': 'application/json',
      },
      timeout: config.timeout,
    });
  } catch (error) {
    const accepted = acceptedAnswer(type, error);
    if (!accepted) throw error;
    const message = `Reditus skipped ${type}: ${accepted.skipped}`;
    if (accepted.cause)
      reportCause(
        collector,
        logger,
        { step, code: accepted.cause, status: accepted.status },
        message,
        { event: event.name },
        'warn',
      );
    else logger.debug(message, { status: accepted.status, eventId: event.id });
  }
};
