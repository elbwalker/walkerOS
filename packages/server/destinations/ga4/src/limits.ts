import type { RequestBody } from './types';

export const RESERVED_EVENT_NAMES = [
  'ad_activeview',
  'ad_click',
  'ad_exposure',
  'ad_query',
  'ad_reward',
  'adunit_exposure',
  'app_clear_data',
  'app_exception',
  'app_install',
  'app_remove',
  'app_store_refund',
  'app_update',
  'app_upgrade',
  'dynamic_link_app_open',
  'dynamic_link_app_update',
  'dynamic_link_first_open',
  'error',
  'firebase_campaign',
  'firebase_in_app_message_action',
  'firebase_in_app_message_dismiss',
  'firebase_in_app_message_impression',
  'first_open',
  'first_visit',
  'notification_dismiss',
  'notification_foreground',
  'notification_open',
  'notification_receive',
  'notification_send',
  'os_update',
  'session_start',
  'user_engagement',
];
export const APP_ONLY_EVENT_NAMES = [
  'ad_impression',
  'in_app_purchase',
  'screen_view',
];
export const RESERVED_PARAM_NAMES = ['firebase_conversion'];
export const RESERVED_PARAM_PREFIXES = [
  '_',
  'firebase_',
  'ga_',
  'google_',
  'gtag.',
];
export const MAX_PARAMS = 25;
export const MAX_PARAM_VALUE_LENGTH = 100;
export const MAX_NAME_LENGTH = 40;
export const MAX_USER_ID_LENGTH = 256;
export const MAX_BODY_BYTES = 130000;
export const MAX_AGE_MS = 72 * 3600 * 1000;

const NAME = /^[A-Za-z][A-Za-z0-9_]*$/;
const CLIENT_ID = /^(GA\d\.\d\.)?\d+\.\d+$/;

const isNumber = (value: unknown): boolean =>
  typeof value === 'number' && Number.isFinite(value);

/** Event and parameter names follow one rule. */
function nameRule(label: string, name: string): string[] {
  return [
    ...(name.length > MAX_NAME_LENGTH
      ? [`${label} (over ${MAX_NAME_LENGTH} characters)`]
      : []),
    ...(NAME.test(name)
      ? []
      : [`${label} (not letters, digits and underscores)`]),
  ];
}

/**
 * The GA4 limits a body crosses, each named once with its key, never a
 * value. The body is sent as it is: the entries only inform.
 */
export function limitsCrossed(
  body: RequestBody,
  eventTimestamp: number,
  now: number,
): string[] {
  const [{ name, params }] = body.events;
  const keys = Object.keys(params);
  const entries = nameRule('name', name);

  if (RESERVED_EVENT_NAMES.includes(name))
    entries.push(`name ${name} (reserved by Google Analytics)`);
  if (APP_ONLY_EVENT_NAMES.includes(name))
    entries.push(`name ${name} (app streams only)`);
  if (keys.length > MAX_PARAMS) entries.push(`params (over ${MAX_PARAMS})`);
  for (const key of keys)
    if (RESERVED_PARAM_NAMES.includes(key))
      entries.push(`params.${key} (reserved by Google Analytics)`);
  for (const key of keys) {
    const prefix = RESERVED_PARAM_PREFIXES.find((item) => key.startsWith(item));
    if (prefix && !RESERVED_PARAM_NAMES.includes(key))
      entries.push(`params.${key} (reserved prefix ${prefix})`);
  }
  for (const key of keys) entries.push(...nameRule(`params.${key}`, key));
  for (const key of keys) {
    const value = params[key];
    // Google exempts its own session ID formats from the value length.
    if (
      key !== 'session_id' &&
      typeof value === 'string' &&
      value.length > MAX_PARAM_VALUE_LENGTH
    )
      entries.push(`params.${key} (over ${MAX_PARAM_VALUE_LENGTH} characters)`);
  }
  if (
    typeof body.user_id === 'string' &&
    body.user_id.length > MAX_USER_ID_LENGTH
  )
    entries.push(`user_id (over ${MAX_USER_ID_LENGTH} characters)`);
  if (params.transaction_id === '')
    entries.push('params.transaction_id (empty)');
  if (params.value !== undefined) {
    if (!isNumber(params.value)) entries.push('params.value (not a number)');
    if (params.currency === undefined || params.currency === '')
      entries.push('params.value (without currency)');
  }
  if (
    params.engagement_time_msec !== undefined &&
    !isNumber(params.engagement_time_msec)
  )
    entries.push('params.engagement_time_msec (not a number)');
  if (!CLIENT_ID.test(String(body.client_id)))
    entries.push('client_id (not two numbers or a _ga value)');
  if (now - eventTimestamp > MAX_AGE_MS)
    entries.push(`timestamp_micros (older than ${MAX_AGE_MS / 3600000} hours)`);
  if (Buffer.byteLength(JSON.stringify(body)) >= MAX_BODY_BYTES)
    entries.push(`body (${MAX_BODY_BYTES / 1000} kB or more)`);

  return entries;
}
