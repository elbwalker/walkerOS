import type { WalkerOS } from '@walkeros/core';
import type { Context, CustomEvent, Person } from './types';
import {
  getMappingValue,
  isArray,
  isObject,
  isString,
  mappedData,
  reportCause,
  stepId,
} from '@walkeros/core';

/** The internal name of an event or a property, as HubSpot can hold it. */
const NAME = /^[a-z][a-z0-9_]{0,49}$/;

/** The account shows an event with it, and a copied one would get it twice. */
const PREFIX = /^pe\d+_/;

/** HubSpot cuts a longer property value. */
const MAX_LENGTH = 256;

/** What a push has to say, by key: a value never gets into a log line. */
export interface Report {
  /** Mapped, and not handed to HubSpot. */
  leftOut: string[];
  /** Names that exist in no account, so HubSpot stores nothing under them. */
  unknown: string[];
  /** Values not in a form HubSpot documents. */
  odd: string[];
}

export const newReport = (): Report => ({ leftOut: [], unknown: [], odd: [] });

/** HubSpot's script sends the numbers 0 and false empty, but not their text. */
function texts(
  values: WalkerOS.AnyObject,
  place: string,
  { odd, unknown }: Report,
): Record<string, string> {
  const result: Record<string, string> = {};
  for (const [name, value] of Object.entries(values)) {
    if (value === undefined || value === null) continue;
    const text = String(value);
    result[name] = text;
    if (isArray(value) || isObject(value) || text.length > MAX_LENGTH)
      odd.push(`${place}.${name}`);
    if (!NAME.test(name)) unknown.push(`${place}.${name}`);
  }
  return result;
}

/** The contact this event names, or undefined without an email. */
export async function buildPerson(
  event: WalkerOS.Event,
  { config, rule, collector, logger }: Context,
  report: Report,
): Promise<Person | undefined> {
  const mapping = rule?.settings?.identify ?? config.settings?.identify;
  if (mapping === undefined) return undefined;
  const resolved = await getMappingValue(event, mapping, { collector });
  if (resolved !== undefined && !isObject(resolved))
    report.leftOut.push('identify (map it to { email, properties })');
  const { email, properties, ...others }: WalkerOS.AnyObject = isObject(
    resolved,
  )
    ? resolved
    : {};
  for (const [key, value] of Object.entries(others))
    if (value !== undefined)
      report.leftOut.push(`identify.${key} (belongs under properties)`);
  if (!isString(email) || !email.trim()) {
    logger.debug('HubSpot skipped identify: identify resolved to no email', {
      event: event.name,
    });
    return undefined;
  }
  return {
    ...(isObject(properties) &&
      texts(properties, 'identify.properties', report)),
    email,
  };
}

/** The custom event, named as the server destination names it. */
export async function buildEvent(
  event: WalkerOS.Event,
  context: Context,
  report: Report,
): Promise<CustomEvent> {
  const { config, rule, collector } = context;
  const { eventName, properties } = rule?.settings ?? {};
  const name = eventName || event.name.toLowerCase().replace(/\s+/g, '_');
  if (!NAME.test(name) || PREFIX.test(name))
    report.unknown.push(`the event ${name}`);
  const own =
    properties && (await getMappingValue(event, properties, { collector }));
  if (own !== undefined && !isObject(own))
    report.leftOut.push('settings.properties (map it to an object)');
  const { data = {} } = mappedData(context, { object: true });
  return {
    name: `pe${config.settings?.hubId}_${name}`,
    properties: {
      ...texts(data, 'data', report),
      ...(isObject(own) && texts(own, 'properties', report)),
    },
  };
}

/** A code each: the cause log prints one line per code and minute. */
export function tell(
  { leftOut, unknown, odd }: Report,
  event: WalkerOS.Event,
  { collector, logger, id }: Context,
): void {
  const step = stepId('destination', id);
  const about = { event: event.name };
  if (leftOut.length)
    reportCause(
      collector,
      logger,
      { step, code: 'not-sent' },
      `HubSpot gets no ${leftOut.join(', ')}`,
      about,
    );
  if (unknown.length)
    reportCause(
      collector,
      logger,
      { step, code: 'unconfirmed' },
      `HubSpot can hold no name like ${unknown.join(', ')}: a small letter first, then a-z, 0-9 and _, up to 50, without pe<HubID>_`,
      about,
    );
  if (odd.length)
    reportCause(
      collector,
      logger,
      { step, code: 'mapping' },
      `HubSpot gets a list or an object as text, or cuts after ${MAX_LENGTH} characters: ${odd.join(', ')}`,
      about,
      'warn',
    );
}
