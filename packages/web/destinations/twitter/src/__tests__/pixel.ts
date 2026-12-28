import type { Elb, WalkerOS } from '@walkeros/core';
import type { MockScriptDocument } from '@walkeros/web-core/dev';
import type { Config, Env, Rules, Twq } from '../types';
import { startFlow } from '@walkeros/collector';
import { clone, isArray, isObject, Level } from '@walkeros/core';
import { mockScriptDocument } from '@walkeros/web-core/dev';
import { destinationTwitter } from '..';

interface Page {
  twq?: Twq;
  twttr?: { conversion?: unknown };
}

interface Sent {
  what: 'page view' | 'event' | 'automatic';
  /** The pixel, or the Event ID of an event. */
  id: unknown;
  data?: unknown;
}

/**
 * A page where X's script behaves as it does, also where it hurts: it looks for
 * `window.twq` only when it runs for the first time, answers nothing, sends
 * every Event ID and every parameter as given, counts a page view with each
 * `config`, and sends clicks and dataLayer events by itself unless the text
 * `false` came before `config`.
 */
export function x() {
  const calls: unknown[][] = [];
  const sent: Sent[] = [];
  const off = new Set<string>();
  const listening = new Set<string>();

  const exe = async (command?: unknown, ...args: unknown[]) => {
    calls.push([command, ...args]);
    const [first, second, third] = args;
    if (command === 'set' && second === 'false') off.add(`${third} ${first}`);
    if (command === 'config') {
      sent.push({ what: 'page view', id: first });
      if (!off.has(`${first} dataLayerTracking`)) listening.add(String(first));
    }
    if (command === 'event' && first)
      sent.push({ what: 'event', id: first, data: clone(second) });
  };

  return {
    calls,
    sent,
    events: () => sent.filter(({ what }) => what === 'event'),
    pageViews: () =>
      sent.filter(({ what }) => what === 'page view').map(({ id }) => id),
    /** X's script runs on the page, by our tag or by anyone's. */
    load(window: Page) {
      if (window.twttr?.conversion) return;
      window.twttr = { conversion: {} };
      const { twq } = window;
      if (!twq) return;
      twq.exe = (...call) => void exe(...call);
      for (const call of twq.queue ?? []) if (isArray(call)) void exe(...call);
    },
    /** The shop pushes a purchase to window.dataLayer. */
    purchase() {
      for (const id of listening) sent.push({ what: 'automatic', id });
    },
  };
}

/** X's own snippet, without its `config` line. */
export function snippet(window: Page) {
  const queue: unknown[] = [];
  const twq: Twq = Object.assign(
    (...call: unknown[]) =>
      void (twq.exe ? twq.exe(...call) : queue.push(call)),
    { queue },
  );
  if (!window.twq) window.twq = twq;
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

export const ORDER = 'tw-o8z6j-o8z21';
const mapping: Rules = {
  order: { complete: { settings: { eventId: { value: ORDER } } } },
};

interface Flow {
  elb: Elb.Fn;
  lines: Line[];
  window: Page;
  document: MockScriptDocument;
  pixel: ReturnType<typeof x>;
  /** The address changes, without a new page. */
  go(path: string): void;
  /** X's script arrives. */
  load(): void;
}

interface Line {
  level: string;
  message: string;
  code?: unknown;
}

/** A flow on a page with X's script, which arrives with `load`. */
export async function start(
  config: Config = {},
  steps = ['o8z6j'],
  level = Level.WARN,
): Promise<Flow> {
  const lines: Line[] = [];
  const location = { href: 'https://example.com/' };
  const window: Env['window'] = { location };
  const document = mockScriptDocument();
  const env = { window, document };
  const { elb } = await startFlow({
    logger: {
      level,
      handler: (level, message, { code }) => {
        lines.push({ level: Level[level], message, code });
      },
    },
    destinations: Object.fromEntries(
      steps.map((step) => [
        step,
        {
          code: destinationTwitter,
          env,
          config: {
            loadScript: true,
            settings: { pixelId: step },
            mapping,
            ...config,
          },
        },
      ]),
    ),
  });
  const pixel = x();
  return {
    elb,
    lines,
    window,
    document,
    pixel,
    go: (path) => {
      location.href = `https://example.com${path}`;
    },
    load: () => pixel.load(window),
  };
}

/** The same page after its first page view, with X's script on it. */
export async function started(
  ...options: Parameters<typeof start>
): Promise<Flow> {
  const flow = await start(...options);
  await flow.elb(event('page view', 'first'));
  flow.load();
  return flow;
}

/** The parameters of the one event that was sent. */
export function parameters(pixel: ReturnType<typeof x>) {
  const [{ data }] = pixel.events();
  return isObject(data) ? data : {};
}

export const reason = (result: Elb.PushResult, step = 'o8z6j') =>
  result.failed?.[step]?.reason;
