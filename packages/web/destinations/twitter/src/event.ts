import type { WalkerOS } from '@walkeros/core';
import type { Context, EventParameters, Hashed } from './types';
import {
  getMappingValue,
  isArray,
  isObject,
  isString,
  mappedData,
  reportCause,
  StepError,
  stepId,
} from '@walkeros/core';

const isText = (value: unknown) => isString(value) && value.trim() !== '';
const isEmpty = (value: unknown) => value === undefined || value === '';

const ITEM_KEYS = [
  'content_type',
  'content_id',
  'content_name',
  'content_price',
  'num_items',
  'content_group_id',
];

/** The parameters X documents for an event, each with the form it documents. */
const PARAMETERS: Record<string, (value: unknown) => boolean> = {
  value: (value) =>
    typeof value === 'number' || (isText(value) && !isNaN(Number(value))),
  currency: (value) => isString(value) && /^[A-Z]{3}$/.test(value),
  conversion_id: isText,
  contents: (value) =>
    isArray(value) &&
    value.every(
      (item) =>
        isObject(item) &&
        Object.keys(item).every((key) => ITEM_KEYS.includes(key)),
    ),
  description: isText,
  search_string: isText,
  status: isText,
  twclid: isText,
  twsid: isText,
};

/**
 * E.164, read as the server destination reads it. A national number is left
 * out: a guessed country would match someone else.
 */
function phone(value: string): string {
  const number = value
    .replace(/[\s./-]/g, '')
    .replace(/^\(?(\+|00)?/, '')
    // A (0) right after the country code is not dialled from abroad
    .replace(/^(\d{1,3})\(0\)/, '$1');
  const digits = number.replace(/[()]/g, '');
  if (
    number.includes('(0)') ||
    // 0011 and 001 are exit codes elsewhere: 1 after 00 needs a US number
    (/^\(?00/.test(value) && /^1(?![2-9]\d{9}$)/.test(digits))
  )
    return '';
  return /^[1-9]\d{1,14}$/.test(digits) ? `+${digits}` : '';
}

/** The visitor's keys, named as on the server, in the form X's script hashes. */
function visitor(
  user: unknown,
  leftOut: string[],
  doNotHash: Hashed[] = [],
): EventParameters {
  const params: EventParameters = {};
  if (user === undefined) return params;
  if (!isObject(user)) {
    leftOut.push('user_data (not an object)');
    return params;
  }
  for (const [key, value] of Object.entries(user)) {
    // X's script would hash an empty text, the same for every such visitor
    if (isEmpty(value)) continue;
    const text = typeof value === 'number' ? String(value) : value;
    const asMapped = doNotHash.some((hashed) => hashed === key);
    if (!isString(text)) leftOut.push(`user_data.${key} (not one text value)`);
    else if (key === 'email')
      params.email_address = asMapped ? text : text.trim().toLowerCase();
    else if (key === 'twclid') params.twclid = text;
    else if (key === 'phone') {
      const number = asMapped ? text : phone(text.trim());
      if (number) params.phone_number = number;
      else leftOut.push('user_data.phone (no country code, or not E.164)');
    } else leftOut.push(`user_data.${key} (not a field of the pixel)`);
  }
  if (params.email_address === '') delete params.email_address;
  return params;
}

/** Whether X's script sends the Event ID to this pixel: tw-<pixel>-<event>. */
function belongsTo(eventId: string, pixelId: string): boolean {
  const [prefix, pixel, event, ...rest] = eventId.toLowerCase().split('-');
  return (
    prefix === 'tw' &&
    pixel === pixelId.toLowerCase() &&
    !!event &&
    !rest.length
  );
}

/** What `twq('event', ...)` takes for this event. */
export async function buildEvent(
  event: WalkerOS.Event,
  context: Context,
): Promise<[eventId: string, parameters: EventParameters]> {
  const { config, rule, collector, logger, id } = context;
  const { eventId: idValue, ...settings } = rule?.settings ?? {};

  const eventId =
    idValue && (await getMappingValue(event, idValue, { collector }));
  if (!isString(eventId) || !eventId.trim())
    throw new StepError(
      `X has no Event ID for ${event.name}: write the rule's settings.eventId as { "value": "tw-..." }`,
      { code: 'missing-input' },
    );

  const own = await getMappingValue(event, { map: settings }, { collector });
  const { user_data: user, ...data }: WalkerOS.AnyObject = {
    ...mappedData(context, { object: true }).data,
    ...(isObject(own) ? own : {}),
  };

  const leftOut: string[] = [];
  const params: Record<string, unknown> = { conversion_id: event.id };
  for (const [key, value] of Object.entries(data)) {
    if (isEmpty(value)) continue;
    // X's script sends any other key in clear, or lets it replace its own
    if (Object.keys(PARAMETERS).includes(key)) params[key] = value;
    else leftOut.push(`${key} (not a field of the pixel)`);
  }
  const odd = Object.keys(params).filter(
    (key) => !PARAMETERS[key](params[key]),
  );
  if (params.value !== undefined && params.currency === undefined)
    odd.push('currency (none beside value)');
  const known = visitor(user, leftOut, config.settings?.doNotHash);

  // A code each: the cause log prints one line per code and minute
  const step = stepId('destination', id);
  if (!belongsTo(eventId, config.settings?.pixelId ?? ''))
    reportCause(
      collector,
      logger,
      { step, code: 'unconfirmed' },
      'X may not count this event: eventId is no Event ID of the pixel in settings (tw-<pixelId>-...)',
      { event: event.name },
    );
  if (leftOut.length)
    reportCause(
      collector,
      logger,
      { step, code: 'not-sent' },
      `X Pixel left out ${leftOut.join(', ')}`,
      { event: event.name },
    );
  if (odd.length)
    reportCause(
      collector,
      logger,
      { step, code: 'mapping' },
      `X Pixel parameters not in the form X documents: ${odd.join(', ')}`,
      { event: event.name },
      'warn',
    );
  return [eventId, { ...params, ...known }];
}
