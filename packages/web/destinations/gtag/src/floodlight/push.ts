import type { WalkerOS } from '@walkeros/core';
import type { Env, FloodlightSettings, ReportParam } from '../types';
import { isArray, isObject, isString } from '@walkeros/core';
import { getEnv } from '@walkeros/web-core';
import { METHODS } from './activity';

/** The mapped values Google does not count as they are, by name and reason. */
function crossedLimits(
  params: Gtag.CustomParams,
  needed: Set<string>,
): string[] {
  const { value, quantity, session_id, transaction_id, user_data } = params;
  const crossed: string[] = [];
  if (needed.has('value') && (value === '' || Number.isNaN(Number(value))))
    crossed.push('value (no number)');
  if (needed.has('quantity') && !(Number(quantity) > 0))
    crossed.push('quantity (no number above 0)');
  if (needed.has('session_id') && !session_id)
    crossed.push('session_id (missing)');
  if (
    needed.has('transaction_id') &&
    !/^[a-z0-9]+$/i.test(String(transaction_id))
  )
    crossed.push('transaction_id (not only letters and digits)');

  for (const [name, entry] of Object.entries(params)) {
    if (!/^u\d+$/i.test(name)) continue;
    if (!/^u([1-9]\d?|100)$/.test(name))
      crossed.push(`${name} (not u1 to u100)`);
    else if (String(entry).includes('[object '))
      crossed.push(`${name} (an object)`);
    else if (/["<>#]/.test(String(entry)))
      crossed.push(`${name} (contains ", <, > or #)`);
  }

  const phone = isObject(user_data) ? user_data.phone_number : undefined;
  if (phone !== undefined && !(isString(phone) && phone.startsWith('+')))
    crossed.push('phone_number (no leading +)');
  return crossed;
}

/**
 * Counts the event for every activity as configured. Floodlight ignores the
 * event name. It is a name no page uses, because a dataLayer source reads this
 * call too and must not take it for the page's own `purchase` or `conversion`.
 */
export function pushFloodlightEvent(
  event: WalkerOS.Event,
  settings: FloodlightSettings,
  activity: string | string[],
  data: WalkerOS.AnyObject,
  env: Env | undefined,
  report: ReportParam,
  userData?: Record<string, unknown>,
): unknown {
  const sendTo = (isArray(activity) ? activity : [activity]).map(
    (entry) => `${settings.advertiserId}/${entry}`,
  );
  const params: Gtag.CustomParams = {
    send_to: sendTo.length === 1 ? sendTo[0] : sendTo,
    ...(userData && { user_data: userData }),
    ...data,
  };

  const needed = new Set<string>();
  for (const target of [params.send_to].flat()) {
    const method = /^DC-\d+\/[^/+]+\/[^/+]+\+(\w+)$/.exec(String(target))?.[1];
    const needs = METHODS.get(method?.toLowerCase());
    if (needs) needs.forEach((name) => needed.add(name));
    else if (!/^(AW|G|GT)-/.test(String(target)))
      report(
        'Google sends nothing for this Floodlight address: it is no DC-<advertiser>/<group>/<activity>+<counting method>',
        { mappingKey: data.send_to === undefined ? 'activity' : 'send_to' },
        'error',
        'not-sent',
      );
  }
  if (needed.has('transaction_id') && params.transaction_id === undefined)
    params.transaction_id = event.id;
  const session = event.user?.session;
  if (needed.has('session_id') && session && params.session_id === undefined)
    params.session_id = session;

  const crossed = crossedLimits(params, needed);
  if (crossed.length)
    report('Floodlight limits crossed: ' + crossed.join(', '), {}, 'warn');

  return getEnv<Env>(env).window.gtag!('event', 'floodlight', params);
}
