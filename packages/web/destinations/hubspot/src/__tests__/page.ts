import type { Elb, WalkerOS } from '@walkeros/core';
import type { MockScriptDocument } from '@walkeros/web-core/dev';
import type { Config, Env, Rules } from '../types';
import { startFlow } from '@walkeros/collector';
import { isArray, isFunction, isObject, Level } from '@walkeros/core';
import { mockScriptDocument } from '@walkeros/web-core/dev';
import { destinationHubspot } from '..';

type Window = Env['window'];

interface Sent {
  what: 'view' | 'event';
  /** The path of a page view, the name of an event. */
  name: string;
  properties?: Record<string, string>;
  person?: Record<string, unknown>;
  /** False: HubSpot counts the visitor as not agreed. */
  agreed: boolean;
  visitor: number;
}

/** The commands HubSpot takes out of a waiting queue first, in its order. */
const FIRST = ['setPath', 'identify', 'doNotTrack'];

/** How HubSpot remembers a no, also on later pages. */
export const SILENT = '__hs_do_not_track=yes';

/**
 * HubSpot's two scripts as they behave, also where it hurts: the analytics
 * script sends without waiting for the consent script, answers nothing, takes
 * the first argument of a push only, runs priority commands of a waiting queue
 * before the page view it brings along, merges a person into the last one and
 * into the object it was given, and sends 0 and false empty.
 */
export function hubspot(window: Window, document: { cookie: string }) {
  const sent: Sent[] = [];
  const listeners: Array<() => void> = [];
  let path: string | undefined;
  let person: Record<string, unknown> | undefined;
  let visitor = 1;
  let consent: boolean | undefined;
  let heard = false;

  const send = (what: Sent['what'], name: string, properties?: unknown) => {
    if (document.cookie.includes(SILENT)) return;
    const pu = window.location?.href ?? '';
    window.__hsPixelLog = [
      ...(window.__hsPixelLog ?? []),
      {
        ...(what === 'view' && { k: 1 }),
        u: `https://track.hubspot.com/__ptq.gif?${new URLSearchParams({ pu })}`,
      },
    ];
    sent.push({
      what,
      name,
      ...(isObject(properties) && {
        properties: Object.fromEntries(
          Object.entries(properties).map(([k, v]) => [k, v ? String(v) : '']),
        ),
      }),
      ...(person && { person: { ...person } }),
      agreed: heard && consent === true,
      visitor,
    });
  };
  const tracker = {
    identify: (next: Record<string, unknown>) => {
      person = Object.assign(next, { ...person, ...next });
    },
    resetVisitorIdentity: () => {
      person = undefined;
      visitor += 1;
    },
  };
  const run = (command: unknown) => {
    if (isFunction(command)) return void command(tracker);
    if (!isArray(command)) return;
    const [name, value] = command;
    if (name === 'setPath') path = String(value);
    if (name === 'identify' && isObject(value)) tracker.identify(value);
    if (name === 'doNotTrack')
      document.cookie = isObject(value) && value.track ? '' : SILENT;
    if (name === 'trackPageView')
      send('view', path ?? window.location?.href ?? '');
    if (name === 'trackCustomBehavioralEvent' && isObject(value))
      send('event', String(value.name), value.properties);
  };
  /** The analytics script hears a consent as the last listener. */
  const hear = () => {
    if (consent === undefined) return;
    heard = true;
    if (!consent) tracker.resetVisitorIdentity();
  };
  const runConsent = (command: unknown) => {
    if (!isArray(command)) return;
    const [name, value] = command;
    if (name === 'addPrivacyConsentListener' && isFunction(value)) {
      if (consent !== undefined) value();
      listeners.push(() => void value());
    }
    if (name === 'setHubSpotConsent' && isObject(value)) {
      consent = value.analytics === true;
      listeners.forEach((listener) => listener());
      if (started) hear();
    }
  };
  let started = false;
  let consentStarted = false;
  const waiting = (queue: unknown): unknown[] =>
    isArray(queue) ? queue.splice(0) : [];

  return {
    sent,
    /** A command of the page itself, once the analytics script has started. */
    run,
    views: () => sent.filter(({ what }) => what === 'view'),
    events: () => sent.filter(({ what }) => what === 'event'),
    /** The analytics script starts, with the page view of the account. */
    start() {
      started = true;
      const calls = (window._hsq = window._hsq ?? []);
      const queue = waiting(calls);
      // The array stays the same, its push does not
      calls.push = run;
      if (consentStarted) hear();
      const isFirst = (command: unknown) =>
        isArray(command) && FIRST.includes(String(command[0]));
      const isView = (command: unknown) =>
        isArray(command) && command[0] === 'trackPageView';
      [['trackPageView'], ...queue].filter(isFirst).forEach(run);
      [['trackPageView'], ...queue].filter(isView).forEach(run);
      queue
        .filter((command) => !isFirst(command) && !isView(command))
        .forEach(run);
    },
    /** The consent script starts. */
    startConsent() {
      consentStarted = true;
      const calls = (window._hsp = window._hsp ?? []);
      const queue = waiting(calls);
      calls.push = runConsent;
      queue.forEach(runConsent);
      if (started) hear();
    },
  };
}

const mapping: Rules = {
  form: {
    submit: {
      settings: {
        eventName: 'lead_sent',
        identify: {
          map: {
            email: 'data.email',
            properties: { map: { firstname: 'data.firstname' } },
          },
        },
      },
    },
  },
};

interface Line {
  level: string;
  message: string;
  code?: unknown;
}

type Script = ReturnType<MockScriptDocument['createElement']>;

/** A document whose scripts load and fail when the test says so. */
function scripts() {
  const document = mockScriptDocument();
  const listeners: Array<[unknown, string, () => void]> = [];
  const nameOf = (script: Script) =>
    script.getAttribute('id') || script.getAttribute('src') || '';
  const all = () => document.querySelectorAll('script');
  const page = {
    ...document,
    createElement: (tag: string) => {
      const script = document.createElement(tag);
      script.addEventListener = (type, listener) => {
        listeners.push([script, type, listener]);
      };
      return script;
    },
    cookie: '',
    readyState: 'complete',
    addEventListener: (type: string, listener: () => void) => {
      listeners.push([page, type, listener]);
    },
  };
  return {
    document: page,
    /** HubSpot's loader puts a script on the page, unless its id is there. */
    add(id: string, src?: string): boolean {
      if (all().some((script) => script.getAttribute('id') === id))
        return false;
      const script = page.createElement('script');
      script.setAttribute('id', id);
      if (src) script.src = src;
      document.head.appendChild(script);
      return true;
    },
    ids: () => all().map(nameOf),
    loaders: () => all().filter((script) => script.getAttribute('src')),
    /** On the script of this id, else on the document. */
    fire(type: string, id?: string) {
      this.fireOn(all().find((script) => nameOf(script) === id) ?? page, type);
    },
    fireOn(target: unknown, type: string) {
      listeners
        .filter(([on, name]) => on === target && name === type)
        .forEach(([, , listener]) => listener());
    },
  };
}

export const HUB = '12345678';
export const consent = { marketing: true };

interface Flow {
  elb: Elb.Fn;
  lines: Line[];
  window: Window;
  page: ReturnType<typeof scripts>;
  hubspot: ReturnType<typeof hubspot>;
  /** The address changes, without a new page. */
  go(path: string): void;
  /** The loader runs, and the analytics script right after it if it brings it. */
  load(ids?: string[]): Promise<void>;
}

/** A flow on a page, before HubSpot's scripts have arrived. */
export async function start(
  config: Config = {},
  hubs = [HUB],
  window: Window = {},
  /** What the second step has otherwise. */
  second: Config = {},
): Promise<Flow> {
  const lines: Line[] = [];
  const location = { href: 'https://example.com/' };
  Object.assign(window, { location });
  const page = scripts();
  const { elb } = await startFlow({
    logger: {
      level: Level.WARN,
      handler: (level, message, { code }) => {
        lines.push({ level: Level[level], message, code });
      },
    },
    destinations: Object.fromEntries(
      hubs.map((hubId, index) => [
        index ? `hs${index}` : 'hs',
        {
          code: destinationHubspot,
          env: { window, document: page.document },
          config: {
            loadScript: true,
            consent,
            settings: { hubId },
            mapping,
            ...config,
            ...(index && second),
          },
        },
      ]),
    ),
  });
  const vendor = hubspot(window, page.document);
  return {
    elb,
    lines,
    window,
    page,
    hubspot: vendor,
    go: (path: string) => {
      location.href = `https://example.com${path}`;
    },
    async load(ids = ['hs-analytics', `cookieBanner-${HUB}`]) {
      const brought = ids.filter((id) => page.add(id));
      page.fireOn(page.loaders().pop(), 'load');
      await tick();
      if (brought.includes('hs-analytics')) vendor.start();
    },
  };
}

/** Lets waiting promises go on. */
export const tick = () => new Promise((resolve) => setTimeout(resolve));

/** The page after the yes, with both of HubSpot's scripts. */
export async function started(
  ...options: Parameters<typeof start>
): Promise<Flow> {
  const flow = await start(...options);
  const yes = flow.elb('walker consent', consent);
  const view = flow.elb(event('page view'));
  await tick();
  await flow.load();
  flow.hubspot.startConsent();
  await flow.load();
  await Promise.all([yes, view]);
  return flow;
}

export const event = (
  name: string,
  data: WalkerOS.Properties = {},
): WalkerOS.DeepPartialEvent => ({ name, data });

export const reason = (result: Elb.PushResult, step = 'hs') =>
  result.failed?.[step]?.reason;
