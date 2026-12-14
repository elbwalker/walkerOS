import type {
  A7sEventProps,
  A7sRevenuePayload,
  Config,
  Destination,
  Env,
  Settings,
} from './types';
import { isObject, StepError, stepCall } from '@walkeros/core';
import { getEnv, loadVendor, VENDOR_SCRIPT_MARKER } from '@walkeros/web-core';

// Types
export * as DestinationA7s from './types';

const DEFAULT_SCRIPT_SRC = 'https://a7s.ai/js/a7s-privacy.js';
const BEFORE_SEND_REGEX = /^[a-zA-Z_$][\w$]{0,63}$/;
const CURRENCY_REGEX = /^[A-Za-z]{3}$/;
const REVENUE_INPUT_ERROR =
  'A7s Analytics revenue event requires finite non-negative amount and 3-letter currency code';

const A7S_SCRIPT_ATTRIBUTE_NAMES = [
  'referrerpolicy',
  'data-site',
  'data-url-privacy',
  'data-api',
  'data-cookieless',
  'data-referrer',
  'data-utm-allowlist',
  'data-mask-paths',
  'data-before-send',
  'data-debug',
] as const;

interface EffectiveA7sScriptConfig {
  src: string;
  siteKey: string;
  attributes: Record<string, string>;
}

interface ActiveWindowScript {
  config: EffectiveA7sScriptConfig;
  document: Document;
  script: HTMLScriptElement;
}

/**
 * Tracks the active A7s Analytics script per window across script URLs.
 * Keyed on env.window so mock windows in tests remain isolated and are
 * garbage-collected without mutating window globals.
 */
const activeWindowScripts = new WeakMap<object, ActiveWindowScript>();

/**
 * Tracks injected A7s script elements whose load failed so a failed load does
 * not permanently lock out retries on that window.
 */
const failedScripts = new WeakSet<Element>();

export const destinationA7s: Destination = {
  type: 'a7s',

  config: {},

  init({ config, env }) {
    const { window, document } = getEnv<Env>(env);
    const settings = config.settings || {};

    // The script attributes every event to the site of its data-site
    if (config.loadScript && (!settings.siteKey || !settings.siteKey.trim()))
      throw new StepError(
        'A7s Analytics with loadScript needs settings siteKey',
        {
          code: 'config',
        },
      );

    if (
      settings.beforeSend !== undefined &&
      !BEFORE_SEND_REGEX.test(settings.beforeSend)
    )
      throw new StepError(
        'A7s Analytics settings beforeSend must be a valid global function name',
        { code: 'config' },
      );

    // One A7s Analytics tracker runs per window (window.a7s.ready ignores
    // later scripts even from another URL, and settings are captured once at
    // load time): reject conflicting siteKeys or script settings before
    // injecting a script.
    const effectiveConfig = config.loadScript
      ? buildEffectiveScriptConfig(settings, resolveScriptSrc(settings))
      : undefined;
    if (effectiveConfig) {
      assertCompatibleWindowScript(window, document, effectiveConfig);
    }

    vendor(config, settings, env);

    if (effectiveConfig && document) {
      trackWindowScript(window, document, effectiveConfig);
    }

    window.a7s =
      window.a7s ||
      function () {
        (window.a7s!.q = window.a7s!.q || []).push(arguments);
      };

    return config;
  },

  async push(event, { config, rule, data, env }) {
    vendor(config, config.settings, env).check();

    const { window } = getEnv<Env>(env);
    const { a7s } = window;
    if (!a7s)
      throw new StepError('A7s Analytics not ready: window.a7s is missing', {
        code: 'vendor-not-ready',
      });

    // A silent rule sends no A7s Analytics event
    if (!rule?.silent) {
      // A rule name (already applied to event.name) passes through, and a
      // page view defaults to the pageview command A7s Analytics counts
      const name =
        !rule?.name && event.name === 'page view' ? 'pageview' : event.name;

      // a7s('visitor', cb) is a read-only visitor ID query, not an event
      if (name === 'visitor')
        throw new StepError(
          'A7s Analytics reserves "visitor" for reading the visitor ID; rename the event in your mapping',
          { code: 'config' },
        );

      if (name === 'pageview') {
        await stepCall(
          () => a7s('pageview'),
          'transport',
          'A7s Analytics call failed',
        );
      } else if (name === 'revenue') {
        const payload = extractRevenue(data);
        await stepCall(
          () => a7s('revenue', payload),
          'transport',
          'A7s Analytics call failed',
        );
      } else {
        const props = extractProps(data);
        await stepCall(
          () => (props ? a7s(name, props) : a7s(name)),
          'transport',
          'A7s Analytics call failed',
        );
      }
    }
  },
};

function resolveScriptSrc(settings?: Settings): string {
  return settings?.scriptUrl || DEFAULT_SCRIPT_SRC;
}

function isPrivacyScript(scriptSrc: string): boolean {
  const path = scriptSrc.split(/[?#]/)[0];
  return path.endsWith('-privacy.js');
}

function buildScriptAttributes(
  settings: Settings | undefined,
  scriptSrc: string,
): Record<string, string> {
  const attributes: Record<string, string> = {
    referrerpolicy: 'no-referrer',
  };

  if (settings?.siteKey) attributes['data-site'] = settings.siteKey;

  const urlPrivacy =
    settings?.urlPrivacy ??
    (isPrivacyScript(scriptSrc) ? 'standard' : undefined);
  if (urlPrivacy) attributes['data-url-privacy'] = urlPrivacy;

  if (settings?.api) attributes['data-api'] = settings.api;
  if (settings?.cookieless === true) attributes['data-cookieless'] = '';
  if (settings?.referrer) attributes['data-referrer'] = settings.referrer;
  if (settings?.utmAllowlist !== undefined)
    attributes['data-utm-allowlist'] = settings.utmAllowlist;
  if (settings?.maskPaths) attributes['data-mask-paths'] = settings.maskPaths;
  if (settings?.beforeSend !== undefined)
    attributes['data-before-send'] = settings.beforeSend;
  if (settings?.debug === true) attributes['data-debug'] = '';

  return attributes;
}

function buildEffectiveScriptConfig(
  settings: Settings,
  scriptSrc: string,
): EffectiveA7sScriptConfig {
  return {
    src: scriptSrc,
    siteKey: settings.siteKey ?? '',
    attributes: buildScriptAttributes(settings, scriptSrc),
  };
}

function isSameScriptConfig(
  a: EffectiveA7sScriptConfig,
  b: EffectiveA7sScriptConfig,
): boolean {
  if (a.src !== b.src || a.siteKey !== b.siteKey) return false;
  const aKeys = Object.keys(a.attributes);
  const bKeys = Object.keys(b.attributes);
  if (aKeys.length !== bKeys.length) return false;
  return aKeys.every((key) => a.attributes[key] === b.attributes[key]);
}

function readScriptConfig(script: HTMLScriptElement): EffectiveA7sScriptConfig {
  const attributes: Record<string, string> = {};
  for (const name of A7S_SCRIPT_ATTRIBUTE_NAMES) {
    const value = script.getAttribute(name);
    if (value !== null) attributes[name] = value;
  }
  return {
    src: script.getAttribute('src') ?? '',
    siteKey: attributes['data-site'] ?? '',
    attributes,
  };
}

function markedScripts(doc: Document): HTMLScriptElement[] {
  return Array.from(
    doc.querySelectorAll<HTMLScriptElement>(`script[${VENDOR_SCRIPT_MARKER}]`),
  ).filter((el) => el.getAttribute(VENDOR_SCRIPT_MARKER) !== null);
}

function findMarkedScriptBySrc(
  doc: Document,
  src: string,
): HTMLScriptElement | undefined {
  return markedScripts(doc).find((el) => el.getAttribute('src') === src);
}

function findExistingA7sScriptConfig(
  win: object,
  doc: Document | undefined,
  requestedSrc: string,
): EffectiveA7sScriptConfig | undefined {
  const tracked = activeWindowScripts.get(win);
  if (tracked) {
    if (
      !failedScripts.has(tracked.script) &&
      markedScripts(tracked.document).includes(tracked.script)
    ) {
      return tracked.config;
    }
    activeWindowScripts.delete(win);
  }

  if (!doc) return undefined;

  const activeMarked = markedScripts(doc).filter(
    (el) => !failedScripts.has(el),
  );
  const existing =
    activeMarked.find((el) => el.getAttribute('src') === requestedSrc) ??
    activeMarked.find((el) => el.getAttribute('data-site') !== null);

  return existing ? readScriptConfig(existing) : undefined;
}

function assertCompatibleWindowScript(
  win: object,
  doc: Document | undefined,
  requested: EffectiveA7sScriptConfig,
): void {
  const existing = findExistingA7sScriptConfig(win, doc, requested.src);
  if (!existing) return;

  if (existing.siteKey !== requested.siteKey)
    throw new StepError(
      `A7s Analytics script already loaded for site ${existing.siteKey}: use one destination per siteKey`,
      { code: 'config' },
    );

  if (!isSameScriptConfig(existing, requested))
    throw new StepError(
      `A7s Analytics script already loaded for site ${existing.siteKey} with different script settings: use matching script configuration when sharing a siteKey`,
      { code: 'config' },
    );
}

function trackWindowScript(
  win: object,
  doc: Document,
  config: EffectiveA7sScriptConfig,
): void {
  const script = findMarkedScriptBySrc(doc, config.src);
  if (!script || failedScripts.has(script)) return;
  if (activeWindowScripts.get(win)?.script === script) return;

  activeWindowScripts.set(win, { config, document: doc, script });
  script.addEventListener('error', () => {
    failedScripts.add(script);
    if (activeWindowScripts.get(win)?.script === script) {
      activeWindowScripts.delete(win);
    }
  });
}

function extractRevenue(data: unknown): A7sRevenuePayload {
  if (!isObject(data))
    throw new StepError(REVENUE_INPUT_ERROR, { code: 'missing-input' });

  const { amount, currency, orderId } = data;
  if (
    typeof amount !== 'number' ||
    !Number.isFinite(amount) ||
    amount < 0 ||
    typeof currency !== 'string' ||
    !CURRENCY_REGEX.test(currency)
  )
    throw new StepError(REVENUE_INPUT_ERROR, { code: 'missing-input' });

  const payload: A7sRevenuePayload = {
    amount,
    currency: currency.toUpperCase(),
  };

  if (typeof orderId === 'string' && orderId.trim().length > 0)
    payload.orderId = orderId;

  return payload;
}

function extractProps(data: unknown): A7sEventProps | undefined {
  if (!isObject(data)) return undefined;

  const props: A7sEventProps = {};
  let hasKeys = false;

  for (const [key, value] of Object.entries(data)) {
    if (
      typeof value === 'string' ||
      (typeof value === 'number' && Number.isFinite(value)) ||
      typeof value === 'boolean'
    ) {
      props[key] = value;
      hasKeys = true;
    }
  }

  return hasKeys ? props : undefined;
}

/**
 * The script `loadVendor` injects with `loadScript`. a7s replays its own
 * queue, so it is called synchronously and only a failed script is reported.
 */
function vendor(
  config: Pick<Config, 'loadScript' | 'timeout'>,
  settings: Settings | undefined,
  env?: Env,
) {
  const scriptSrc = config.loadScript ? resolveScriptSrc(settings) : undefined;
  return loadVendor(scriptSrc, () => getEnv<Env>(env).window.a7s, {
    timeout: config.timeout,
    attributes: scriptSrc
      ? buildScriptAttributes(settings, scriptSrc)
      : undefined,
    document: getEnv<Env>(env).document,
  });
}

export default destinationA7s;
