import type { WalkerOS } from '@walkeros/core';
import type {
  ContentItem,
  DataType,
  EventData,
  EventName,
  EventOptions,
  StandardEventName,
} from './types';
import type { Report } from './values';
import {
  getCurrencyMinorUnits,
  isArray,
  isObject,
  isString,
  StepError,
} from '@walkeros/core';
import { defined, isEmpty, take, text } from './values';

const DATA_TYPES: Record<StandardEventName, DataType> = {
  appointment_scheduled: 'customer_action',
  checkout_started: 'contents',
  contents_viewed: 'contents',
  items_added: 'contents',
  lead_created: 'customer_action',
  order_created: 'contents',
  page_viewed: 'contents',
  registration_completed: 'customer_action',
  subscription_created: 'plan_enrollment',
  trial_started: 'plan_enrollment',
};

const isStandard = (name: string): name is StandardEventName =>
  Object.keys(DATA_TYPES).includes(name);

/** OpenAI takes these only from apps, through the Conversions API. */
const APP_EVENTS = ['app_installed', 'app_opened'];

const CUSTOM_NAME = /^[a-z0-9](?:[a-z0-9_-]{0,62}[a-z0-9])?$/;

/** The mapped keys of the event; the visitor's are in `user.ts`. */
export const EVENT_KEYS = ['id', 'amount', 'currency', 'contents', 'plan_id'];

const ITEM_KEYS = [
  'id',
  'name',
  'content_type',
  'quantity',
  'amount',
  'currency',
];

const unsendable = (message: string) =>
  new StepError(message, { code: 'missing-input' });

/** The name in the form the server destination sends it: OpenAI counts the pair once by it. */
function eventName(rule: string | undefined, event: string): string {
  if (rule === undefined)
    throw unsendable(
      `OpenAI Ads has no event type for ${event}: name it in a mapping rule`,
    );
  const name = rule.trim().replace(/ /g, '_').toLowerCase();
  if (APP_EVENTS.includes(name))
    throw unsendable(
      `OpenAI Ads ${name} does not exist in the browser: send it from a server`,
    );
  if (name === 'custom' || !CUSTOM_NAME.test(name))
    throw unsendable(
      `OpenAI Ads custom event name "${rule}" is invalid (letters, digits, _ and -, at most 64)`,
    );
  return name;
}

/** An ISO 4217 code, uppercased; any other value as mapped. */
function currencyOf(report: Report, key: string, value: unknown): unknown {
  if (isEmpty(value)) return undefined;
  const code = text(value)?.toUpperCase();
  if (code && getCurrencyMinorUnits(code) !== undefined) return code;
  report.refused.push(`${key} (not an ISO 4217 code)`);
  return value;
}

function wholeNumber(value: unknown): number | undefined {
  const number = Number(text(value));
  return Number.isInteger(number) && number >= 0 ? number : undefined;
}

/** An amount in the minor unit of its currency; one without it as mapped. */
function amountOf(
  report: Report,
  key: string,
  value: unknown,
  currency: unknown,
): unknown {
  if (isEmpty(value)) return undefined;
  const amount = Number(text(value));
  if (!Number.isFinite(amount)) {
    report.refused.push(`${key} (not a number)`);
    return value;
  }
  const digits = isString(currency)
    ? getCurrencyMinorUnits(currency)
    : undefined;
  if (digits === undefined) {
    report.refused.push(`${key} (no ISO 4217 currency)`);
    return value;
  }
  if (amount < 0) report.warned.push(`${key} (less than 0 counts as 0)`);
  return Math.round(amount * 10 ** digits);
}

function contentItem(
  report: Report,
  item: unknown,
  eventCurrency: unknown,
): ContentItem {
  if (!isObject(item)) {
    report.leftOut.push('contents (an item is not an object)');
    return {};
  }
  for (const key of Object.keys(item))
    if (!ITEM_KEYS.includes(key))
      report.leftOut.push(`contents ${key} (not a field of the pixel)`);
  const of = (key: string) =>
    take(report, `contents ${key}`, item[key], text, 'not text');
  const currency = currencyOf(report, 'contents currency', item.currency);
  return defined({
    id: of('id'),
    name: of('name'),
    content_type: of('content_type'),
    quantity: take(
      report,
      'contents quantity',
      item.quantity,
      wholeNumber,
      'not a whole number',
    ),
    amount: amountOf(
      report,
      'contents amount',
      item.amount,
      currency ?? eventCurrency,
    ),
    currency,
  });
}

function contentsOf(
  report: Report,
  value: unknown,
  currency: unknown,
): ContentItem[] | undefined {
  const items = take(
    report,
    'contents',
    value,
    (list) => (isArray(list) ? list : undefined),
    'not a list',
  )
    ?.map((item) => contentItem(report, item, currency))
    // An item none of whose fields resolved has nothing to send
    .filter((item) => Object.keys(item).length);
  return items?.length ? items : undefined;
}

/** What `measureSingle` takes for this event, after the pixel ID. */
export function buildEvent(
  event: WalkerOS.Event,
  ruleName: string | undefined,
  mapped: WalkerOS.AnyObject,
  report: Report,
): [EventName, EventData, EventOptions] {
  const name = eventName(ruleName, event.name);
  const standard = isStandard(name) ? name : undefined;
  const type = standard ? DATA_TYPES[standard] : 'custom';

  // The script drops an event that carries a field its type does not have
  const only = (key: string, types: DataType[]) => {
    if (types.includes(type)) return mapped[key];
    return take(
      report,
      key,
      mapped[key],
      () => undefined,
      `not on ${type} events`,
    );
  };

  const currency = currencyOf(report, 'currency', mapped.currency);
  return [
    standard ?? 'custom',
    {
      type,
      ...defined({
        amount: amountOf(report, 'amount', mapped.amount, currency),
        currency,
        contents: contentsOf(
          report,
          only('contents', ['contents', 'plan_enrollment', 'custom']),
          currency,
        ),
        plan_id: take(
          report,
          'plan_id',
          only('plan_id', ['plan_enrollment', 'custom']),
          text,
          'not text',
        ),
      }),
    },
    {
      event_id: take(report, 'id', mapped.id, text, 'not text') ?? event.id,
      ...(!standard && { custom_event_name: name }),
    },
  ];
}
