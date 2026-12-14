import type { Config, Destination, Env, Settings } from './types';
import { isObject, StepError, stepCall } from '@walkeros/core';
import { getEnv, loadVendor, VENDOR_SCRIPT_MARKER } from '@walkeros/web-core';

// Types
export * as DestinationA7s from './types';

const DEFAULT_SCRIPT_SRC = 'https://a7s.ai/js/a7s-privacy.js';

export const destinationA7s: Destination = {
  type: 'a7s',

  config: {},

  init({ config, env }) {
    const { window } = getEnv<Env>(env);
    const settings = config.settings || {};

    // The script attributes every event to the site of its data-site
    if (config.loadScript && !settings.siteKey)
      throw new StepError(
        'A7s Analytics with loadScript needs settings siteKey',
        { code: 'config' },
      );

    // The page runs one A7s script: a second destination for another site
    // would reuse it and send to the first destination's site
    const loaded = config.loadScript ? loadedSiteKey(settings, env) : undefined;
    if (loaded !== undefined && loaded !== settings.siteKey)
      throw new StepError(
        `A7s Analytics script already loaded for site ${loaded}: use one destination per site`,
        { code: 'config' },
      );

    vendor(config, settings, env);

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
      // page view defaults to the pageview A7s Analytics counts
      const name =
        !rule?.name && event.name === 'page view' ? 'pageview' : event.name;
      await stepCall(
        () => (isObject(data) ? a7s(name, data) : a7s(name)),
        'transport',
        'A7s Analytics call failed',
      );
    }
  },
};

function scriptSrc(settings?: Settings): string {
  return settings?.scriptUrl || DEFAULT_SCRIPT_SRC;
}

/** The script tag attributes A7s reads once, when the script loads. */
function scriptAttributes(settings: Settings = {}): Record<string, string> {
  const attributes: Record<string, string> = {
    referrerpolicy: 'no-referrer',
  };
  // A privacy script stops without data-url-privacy, so it defaults to standard
  const urlPrivacy =
    settings.urlPrivacy ??
    (scriptSrc(settings).split(/[?#]/)[0].endsWith('-privacy.js')
      ? 'standard'
      : undefined);

  if (settings.siteKey) attributes['data-site'] = settings.siteKey;
  if (urlPrivacy) attributes['data-url-privacy'] = urlPrivacy;
  if (settings.api) attributes['data-api'] = settings.api;
  if (settings.cookieless) attributes['data-cookieless'] = '';
  if (settings.referrer) attributes['data-referrer'] = settings.referrer;
  if (settings.utmAllowlist !== undefined)
    attributes['data-utm-allowlist'] = settings.utmAllowlist;
  if (settings.maskPaths) attributes['data-mask-paths'] = settings.maskPaths;
  if (settings.beforeSend) attributes['data-before-send'] = settings.beforeSend;
  if (settings.debug) attributes['data-debug'] = '';

  return attributes;
}

/**
 * The data-site of the A7s script `loadVendor` already injected into the
 * page from the same URL, or undefined without one.
 */
function loadedSiteKey(settings: Settings, env?: Env): string | undefined {
  const script = Array.from(
    getEnv<Env>(env).document.querySelectorAll<HTMLScriptElement>(
      `script[${VENDOR_SCRIPT_MARKER}]`,
    ),
  ).find(
    (script) =>
      script.getAttribute(VENDOR_SCRIPT_MARKER) !== null &&
      script.getAttribute('src') === scriptSrc(settings),
  );
  return script ? (script.getAttribute('data-site') ?? '') : undefined;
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
  return loadVendor(
    config.loadScript ? scriptSrc(settings) : undefined,
    () => getEnv<Env>(env).window.a7s,
    {
      timeout: config.timeout,
      attributes: config.loadScript ? scriptAttributes(settings) : undefined,
      document: getEnv<Env>(env).document,
    },
  );
}

export default destinationA7s;
