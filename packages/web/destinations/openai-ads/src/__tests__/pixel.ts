import type { Elb, WalkerOS } from '@walkeros/core';
import type { Config, Env, Oaiq } from '../types';
import { startFlow } from '@walkeros/collector';
import { clone, isArray, isObject, isString, Level } from '@walkeros/core';
import { mockScriptDocument } from '@walkeros/web-core/dev';
import { destinationOpenAIAds } from '..';
import { examples } from '../dev';

const FIELDS: Record<string, string[]> = {
  contents: ['type', 'amount', 'currency', 'contents'],
  customer_action: ['type', 'amount', 'currency'],
  plan_enrollment: ['type', 'amount', 'currency', 'contents', 'plan_id'],
  custom: ['type', 'amount', 'currency', 'contents', 'plan_id'],
};
const NAMES: Record<string, string> = {
  page_viewed: 'contents',
  contents_viewed: 'contents',
  items_added: 'contents',
  checkout_started: 'contents',
  order_created: 'contents',
  lead_created: 'customer_action',
  registration_completed: 'customer_action',
  appointment_scheduled: 'customer_action',
  subscription_created: 'plan_enrollment',
  trial_started: 'plan_enrollment',
  custom: 'custom',
};
const ITEM = ['id', 'name', 'content_type', 'quantity', 'amount', 'currency'];

const only = (value: object, keys: string[]) =>
  Object.keys(value).every((key) => keys.includes(key));
const whole = (value: unknown) =>
  value === undefined || Number.isInteger(value);
const textOr = (value: unknown) => value === undefined || isString(value);
const currency = (value: unknown) =>
  value === undefined || (isString(value) && /^[a-z]{3}$/i.test(value));

/** Whether OpenAI's script takes the event; it drops any other without an answer. */
export function takes(name: string, data: unknown, options: unknown): boolean {
  if (!isObject(data) || !isObject(options)) return false;
  const type = NAMES[name];
  if (!type || data.type !== type || !only(data, FIELDS[type])) return false;
  if (!whole(data.amount) || !currency(data.currency)) return false;
  if (data.amount !== undefined && !data.currency) return false;
  if (!textOr(data.plan_id) || !textOr(options.event_id)) return false;
  const custom = options.custom_event_name;
  if (name !== 'custom' ? custom !== undefined : !isString(custom))
    return false;
  if (
    isString(custom) &&
    (custom in NAMES || !/^[a-z0-9]([\w-]{0,62}[a-z0-9])?$/i.test(custom))
  )
    return false;
  if (data.contents === undefined) return true;
  return (
    isArray(data.contents) &&
    data.contents.every(
      (item) =>
        isObject(item) &&
        only(item, ITEM) &&
        item.id !== '' &&
        [item.id, item.name, item.content_type].every(textOr) &&
        [item.quantity, item.amount].every(whole) &&
        currency(item.currency) &&
        (item.amount === undefined || !!(item.currency ?? data.currency)),
    )
  );
}

interface Sent {
  pixel: string;
  name: string;
  id: unknown;
  data: unknown;
  user?: unknown;
}

/**
 * A pixel that behaves like OpenAI's script, also where it hurts: it replays the
 * queue when it loads, holds the events until `leave`, reads the one visitor of
 * the page only then, keeps a denial from an earlier visit, and drops an event
 * without an answer.
 */
export function openai(deniedBefore = false) {
  let consent = !deniedBefore;
  let waiting: Sent[] = [];
  const pixels = new Map<string, unknown>();
  const calls: unknown[][] = [];
  const sent: Sent[] = [];
  const dropped: unknown[] = [];

  const measure = (ids: string[], [name, data, options]: unknown[]) => {
    const known = ids.filter((id) => pixels.has(id));
    const id = isObject(options) ? options.event_id : undefined;
    if (!consent || !known.length || !takes(String(name), data, options))
      dropped.push(id);
    else
      for (const pixel of known)
        waiting.push({ pixel, name: String(name), id, data: clone(data) });
  };

  const oaiq = (command: unknown, ...args: unknown[]): void => {
    calls.push([command, ...args]);
    const [first, ...rest] = args;
    if (command === 'init' && isObject(first))
      pixels.set(
        String(first.pixelId),
        'user' in first ? clone(first.user) : pixels.get(String(first.pixelId)),
      );
    if (command === 'consent' && typeof first === 'boolean') {
      consent = first;
      if (!consent) waiting = [];
    }
    if (command === 'measure') measure([...pixels.keys()], args);
    if (command === 'measureSingle') measure([String(first)], rest);
  };

  return {
    calls,
    sent,
    dropped,
    /** The script arrives on the page. */
    load(window: { oaiq?: Oaiq }) {
      const queue = window.oaiq?.q ?? [];
      window.oaiq = oaiq;
      for (const call of queue)
        if (isArray(call)) oaiq(call[0], ...call.slice(1));
    },
    /** A second of quiet passes, or the visitor leaves. */
    leave() {
      sent.push(
        ...waiting.map((event) => ({
          ...event,
          user: pixels.get(event.pixel),
        })),
      );
      waiting = [];
    },
  };
}

/** Without a consent of its own: an event that carries one is not held. */
export const event = (
  name: string,
  id: string,
  props: WalkerOS.DeepPartialEvent = {},
): WalkerOS.DeepPartialEvent => ({
  name,
  id,
  source: { type: 'browser', platform: 'web', url: 'https://example.com/' },
  ...props,
});

interface Line {
  level: string;
  message: string;
  code?: unknown;
  event?: unknown;
}

export async function start(
  config: Config = {},
  window: Env['window'] = {},
  steps = ['openai'],
  level = Level.WARN,
): Promise<{ elb: Elb.Fn; lines: Line[]; window: Env['window'] }> {
  const lines: Line[] = [];
  const env = { window, document: mockScriptDocument() };
  const { elb } = await startFlow({
    logger: {
      level,
      handler: (level, message, { code, event }) => {
        lines.push({ level: Level[level], message, code, event });
      },
    },
    destinations: Object.fromEntries(
      steps.map((step) => [
        step,
        {
          code: destinationOpenAIAds,
          env,
          config: {
            loadScript: true,
            settings: { ...examples.minimal.settings, pixelId: step },
            ...config,
          },
        },
      ]),
    ),
  });
  return { elb, lines, window };
}
