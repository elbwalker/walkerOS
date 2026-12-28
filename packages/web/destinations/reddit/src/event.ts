import type { WalkerOS } from '@walkeros/core';
import type { Context, EventData, Hashed, Product } from './types';
import {
  deleteByPath,
  isArray,
  isObject,
  isString,
  mappedData,
  reportCause,
  StepError,
  stepId,
} from '@walkeros/core';

/** Reddit's own events. Every other name is an event of type `Custom`. */
const STANDARD = [
  'PageVisit',
  'ViewContent',
  'Search',
  'AddToCart',
  'AddToWishlist',
  'Purchase',
  'Lead',
  'SignUp',
];

const isEmpty = (value: unknown) =>
  value === undefined || value === null || value === '';
const isNumeric = (value: unknown) =>
  (typeof value === 'number' || (isString(value) && value.trim() !== '')) &&
  Number.isFinite(Number(value));
const isId = (value: unknown) => isString(value) || typeof value === 'number';
/** An address Reddit's script takes. For any other it sends 64 zeros. */
const EMAIL = /^[\w.!#$%&'*+/=?^`{|}~-]+@[a-z\d-]+(\.[a-z\d-]+)*$/i;

/** A field of the pixel, and the form of its value Reddit documents. */
type Field<T> = [name: keyof T, valid: (value: unknown) => boolean];

type Metadata = Pick<
  EventData,
  'conversionId' | 'value' | 'currency' | 'itemCount'
>;

/** The fields under their names in Reddit's Conversions API. */
const METADATA: Record<string, Field<Metadata>> = {
  conversion_id: ['conversionId', isId],
  value_decimal: ['value', isNumeric],
  currency: [
    'currency',
    (value) => isString(value) && /^[A-Z]{3}$/.test(value),
  ],
  item_count: ['itemCount', isNumeric],
};
const ITEM: Record<string, Field<Product>> = {
  id: ['id', isId],
  name: ['name', isString],
  category: ['category', isString],
  quantity: ['quantity', isNumeric],
  item_price: ['itemPrice', isNumeric],
};

/** The keys each of the two objects takes, to say where a key beside them belongs. */
const PLACES = {
  event_metadata: [...Object.keys(METADATA), 'products'],
  user: ['email', 'phone_number', 'external_id'],
};

/** What a person has to know about one event, by the name of the field. */
interface Report {
  /** Mapped, and not part of what Reddit gets. */
  leftOut: Set<string>;
  /** An email or phone of this visitor that Reddit's script would not take. */
  refused: Set<string>;
  /** Sent as mapped, in a form Reddit does not document. */
  odd: Set<string>;
}

/** The fields of `source` the pixel takes, under its names, as mapped. */
function take<T extends object>(
  source: WalkerOS.AnyObject,
  fields: Record<string, Field<T>>,
  path: string,
  { leftOut, odd }: Report,
): Partial<Record<keyof T, unknown>> {
  const taken: Partial<Record<keyof T, unknown>> = {};
  for (const [key, value] of Object.entries(source)) {
    // Reddit's script sends null as the text "null"
    if (isEmpty(value)) continue;
    if (!Object.keys(fields).includes(key)) {
      leftOut.add(`${path}.${key}`);
      continue;
    }
    const [name, valid] = fields[key];
    taken[name] = value;
    if (!valid(value)) odd.add(`${path}.${key}`);
  }
  return taken;
}

function metadata(source: unknown, report: Report): EventData {
  if (isEmpty(source)) return {};
  if (!isObject(source)) {
    report.leftOut.add('event_metadata (not an object)');
    return {};
  }
  const { products, ...rest } = source;
  const data: EventData = take(rest, METADATA, 'event_metadata', report);
  if (isEmpty(products)) return data;
  const items = isArray(products) ? products : [products];
  // A null in the list makes the script throw, and stops the calls behind it
  data.products = items
    .filter(isObject)
    .map((item) => take(item, ITEM, 'products', report));
  if (data.products.length < items.length)
    report.leftOut.add('one of the products (not an object)');
  return data;
}

/**
 * E.164, read as the server destination reads it. A national number is left
 * out: a guessed country would match someone else.
 */
function phone(value: string): string {
  const [main] = value.split(/ext|x|#/i);
  const number = main
    .trim()
    .replace(/[\s./-]/g, '')
    .replace(/^\(?(\+|00)?/, '')
    // A (0) right after the country code is not dialled from abroad
    .replace(/^(\d{1,3})\(0\)/, '$1');
  const digits = number.replace(/[()]/g, '');
  if (
    number.includes('(0)') ||
    // 0011 and 001 are exit codes elsewhere: 1 after 00 needs a US number
    (/^\(?00/.test(main.trim()) && /^1(?![2-9]\d{9}$)/.test(digits))
  )
    return '';
  // Reddit's script refuses fewer than four digits
  return /^[1-9]\d{3,14}$/.test(digits) ? `+${digits}` : '';
}

/** The visitor's keys, named as on the server, in the form its hash has. */
function visitor(
  user: WalkerOS.AnyObject,
  { leftOut, refused }: Report,
  doNotHash: Hashed[] = [],
): EventData {
  const data: EventData = {};
  for (const [key, value] of Object.entries(user)) {
    if (isEmpty(value) || value === false) continue;
    // The pixel takes both for the whole page only
    if (key === 'opt_out' || key === 'data_processing_options')
      throw new StepError(
        `Reddit Pixel cannot send user.${key} with one event, so the event is not sent`,
        { code: 'mapping' },
      );
    const text = typeof value === 'number' ? String(value) : value;
    const asMapped = doNotHash.some((hashed) => hashed === key);
    if (!isString(text)) leftOut.add(`user.${key} (not one text value)`);
    else if (key === 'external_id') data.externalId = text;
    else if (key === 'email') {
      const email = asMapped ? text : text.trim();
      if (asMapped || EMAIL.test(email)) data.email = email;
      else refused.add('user.email (not an address Reddit takes)');
    } else if (key === 'phone_number') {
      const number = asMapped ? text : phone(text);
      if (number) data.phoneNumber = number;
      else refused.add('user.phone_number (no country code, or not E.164)');
    } else leftOut.add(`user.${key}`);
  }
  return data;
}

const plain = (name: string) => name.toLowerCase().replace(/[^a-z]/g, '');

/** What `rdt('track', ...)` takes for this event. */
export function buildEvent(
  event: WalkerOS.Event,
  context: Context,
): [name: string, data: EventData] {
  const { config, collector, logger, id, rule } = context;
  const { data: mapped = {} } = mappedData(context, { object: true });
  const { event_metadata, user, user_data, ...others } = mapped;
  const report: Report = {
    leftOut: new Set(),
    refused: new Set(),
    odd: new Set(),
  };
  const { leftOut, refused, odd } = report;

  for (const [key, value] of Object.entries(others)) {
    if (isEmpty(value)) continue;
    const place = Object.entries(PLACES).find(([, keys]) => keys.includes(key));
    leftOut.add(place ? `${key} (map it under ${place[0]})` : key);
  }
  let known: { user?: WalkerOS.AnyObject } = { user: {} };
  for (const source of [user_data, user])
    if (isObject(source)) known.user = { ...known.user, ...source };
    else if (!isEmpty(source)) leftOut.add('user (not an object)');
  // As on the server, `remove` under one name also holds for the other
  for (const path of rule?.remove ?? [])
    known = deleteByPath(known, path.replace(/^user_data\b/, 'user'));

  const data: EventData = {
    conversionId: event.id,
    ...metadata(event_metadata, report),
    // The script removes these keys from the object it gets, so it is a new one
    ...visitor(known.user ?? {}, report, config.settings?.doNotHash),
  };
  if (data.value !== undefined && data.currency === undefined)
    odd.add('event_metadata.currency (none beside value_decimal)');
  // walkerOS drops an amount that is NaN: the currency is all that is left of it
  if (data.value === undefined && data.currency !== undefined)
    leftOut.add('event_metadata.value_decimal (no amount beside the currency)');

  // The page visit is what Reddit's base code sends, so it needs no rule
  const name = event.name === 'page view' ? 'PageVisit' : event.name;
  const isStandard = STANDARD.includes(name);
  if (!isStandard) {
    data.customEventName = name;
    if (name.length > 64) odd.add('the event name (over 64 characters)');
  }
  const meant =
    !isStandard && STANDARD.find((known) => plain(known) === plain(name));

  // A code each: the cause log prints one line per code and minute
  const step = stepId('destination', id);
  if (meant)
    reportCause(
      collector,
      logger,
      { step, code: 'unconfirmed' },
      `Reddit gets a custom event: the name of its own event is ${meant}`,
      { event: event.name },
    );
  if (leftOut.size)
    reportCause(
      collector,
      logger,
      { step, code: 'not-sent' },
      `Reddit does not get ${[...leftOut].join(', ')}`,
      { event: event.name },
    );
  if (refused.size)
    reportCause(
      collector,
      logger,
      { step, code: 'field-warning' },
      `Reddit Pixel does not take ${[...refused].join(', ')}`,
      { event: event.name },
    );
  if (odd.size)
    reportCause(
      collector,
      logger,
      { step, code: 'mapping' },
      `Reddit Pixel got values not in the form Reddit documents: ${[...odd].join(', ')}`,
      { event: event.name },
      'warn',
    );
  return [isStandard ? name : 'Custom', data];
}
