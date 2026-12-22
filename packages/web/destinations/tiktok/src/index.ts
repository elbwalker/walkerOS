import type { Collector, Logger, WalkerOS } from '@walkeros/core';
import {
  getGrantedConsent,
  getMappingValue,
  isObject,
  mappedData,
  isString,
  reportCause,
  StepError,
  stepCall,
  stepId,
} from '@walkeros/core';
import type { DestinationWeb } from '@walkeros/web-core';
import { getEnv, loadVendor } from '@walkeros/web-core';
import {
  hasLoader,
  hasPageBaseCode,
  isOwnQueue,
  register,
  scriptSrc,
  setup,
} from './setup';
import type {
  Destination,
  IdentifyParams,
  Mapping,
  RuntimeState,
  Settings,
  TTQ,
} from './types';

const TTQ_METHODS = ['load', 'instance'];

/**
 * TikTok's queue (an array, from its base code or `setup()`), a loaded
 * Pixel, or a test mock. The consent methods are no requirement: TikTok's
 * base code has them only where the site added them.
 */
function isTTQ(value: unknown): value is TTQ {
  return (
    (typeof value === 'function' ||
      (typeof value === 'object' && value !== null)) &&
    TTQ_METHODS.every((key) => typeof Reflect.get(value, key) === 'function')
  );
}

// Types export
export * as DestinationTikTok from './types';

/**
 * Read the TikTok `ttq` function off env.window. getEnv() transparently
 * falls through to the global window when env is undefined (production),
 * or uses env.window when the caller provides a mock (tests).
 */
function getTTQ(env?: DestinationWeb.Env): TTQ {
  const { ttq } = getEnv(env).window;
  if (!isTTQ(ttq))
    throw new StepError('TikTok Pixel not ready: window.ttq is missing', {
      code: 'vendor-not-ready',
    });
  return ttq;
}

/**
 * The Pixel script of settings.apiKey, which `loadVendor` injects unless
 * `loadScript` is false. ttq replays its own queue, so it is called
 * synchronously and only a failed script is reported.
 */
function vendor(
  config: {
    loadScript?: boolean;
    timeout?: number;
    settings?: Partial<Settings>;
  },
  env?: DestinationWeb.Env,
) {
  return loadVendor(
    config.loadScript !== false
      ? scriptSrc(config.settings?.apiKey ?? '')
      : undefined,
    () => getEnv(env).window.ttq,
    { timeout: config.timeout, document: getEnv(env).document },
  );
}

/**
 * One Pixel call. A Pixel that throws throws again for the same call, so the
 * push fails without a retry.
 */
function pixelCall(call: () => void, message: string): void {
  try {
    call();
  } catch (cause) {
    throw new StepError(message, {
      code: 'transport',
      retryable: false,
      cause,
    });
  }
}

const IDENTIFY_KEYS = ['email', 'phone_number', 'external_id'] as const;

/**
 * Call the pixel's identify() with the resolved Advanced Matching values,
 * sent as mapped, when one changed since the last push. The Pixel merges
 * each identify into the values it holds, so a key the person's values lack
 * keeps the earlier one (`kept`); `crossed` names values that are no string,
 * TikTok's documented type. `identity` is what the Pixel holds after it,
 * undefined when nothing resolved.
 */
async function applyIdentify(
  ttq: TTQ,
  pixelId: string,
  resolved: WalkerOS.AnyObject<WalkerOS.Property>,
  lastIdentity: IdentifyParams = {},
): Promise<{ identity?: IdentifyParams; kept: string[]; crossed: string[] }> {
  const params: IdentifyParams = {};
  for (const key of IDENTIFY_KEYS) {
    const value = resolved[key];
    if (value !== undefined && value !== null && value !== '')
      params[key] = value;
  }
  const sent = IDENTIFY_KEYS.filter((key) => params[key] !== undefined);
  const kept = IDENTIFY_KEYS.filter(
    (key) => params[key] === undefined && lastIdentity[key] !== undefined,
  );
  const crossed = sent.filter((key) => !isString(params[key]));

  // No non-empty value resolved: nothing to identify. An identity that is
  // already current skips identify() as well.
  if (!sent.length) return { kept, crossed };
  if (sent.some((key) => params[key] !== lastIdentity[key]))
    pixelCall(
      () => ttq.instance(pixelId).identify(params),
      'TikTok identify failed',
    );
  return { identity: { ...lastIdentity, ...params }, kept, crossed };
}

/**
 * Call one of TikTok's consent methods. A base code without them has its
 * queue take the call, as its own methods would.
 */
function consentCall(
  ttq: TTQ,
  method: 'holdConsent' | 'revokeConsent' | 'grantConsent',
): void {
  const call = ttq[method];
  if (call) call.call(ttq);
  else if (Array.isArray(ttq)) ttq.push([method]);
  else throw new TypeError(`ttq.${method} is not a function`);
}

/** One WARN line of the destination: it names keys, never their values. */
function warn(
  collector: Collector.Instance,
  logger: Logger.Instance,
  id: string,
  code: string,
  message: string,
  context: Record<string, unknown>,
): void {
  reportCause(
    collector,
    logger,
    { step: stepId('destination', id), code },
    message,
    context,
    'warn',
  );
}

/**
 * A configured mapping that resolved to nothing skips its call: a declared
 * skip, said once at DEBUG with the event and the mapping key, never the
 * value, so a wrong mapping path does not look like an event without data.
 */
function skipped(
  logger: Logger.Instance,
  event: WalkerOS.Event,
  call: string,
  key: string,
): void {
  logger.debug(`TikTok skipped ${call}: ${key} resolved to nothing`, {
    event: event.name,
  });
}

export const destinationTikTok: Destination = {
  type: 'tiktok',

  config: {},

  async init({ config: initConfig, env, collector, logger, id }) {
    // A copy, so the destructure below does not read keys off the live settings
    const settings = { ...initConfig.settings };
    if (!settings.apiKey)
      throw new StepError('TikTok needs settings.apiKey', { code: 'config' });
    const { limited_data_use } = settings;
    if (limited_data_use !== undefined && typeof limited_data_use !== 'boolean')
      throw new StepError('TikTok limited_data_use is not a boolean', {
        code: 'config',
      });

    // The page's own loader for this pixel: the page loaded it, whether or
    // not ttq still keeps _o.
    const pageLoader = hasLoader(env, settings.apiKey);

    // TikTok's base code on the page loads the Pixel itself (its ttq.load
    // inserts TikTok's loader), and so does the page's own loader: the
    // destination loads no script of its own.
    const config =
      hasPageBaseCode(env) || pageLoader
        ? { ...initConfig, loadScript: false }
        : initConfig;

    // TikTok's base code, unless the page has window.ttq already.
    setup(env);

    // Load the real TikTok Pixel SDK from the CDN. The queue replays
    // once the script executes.
    vendor(config, env);

    const ttq = getTTQ(env);

    // Build ttq.load() second-arg config by stripping walkerOS-specific
    // keys and forwarding the rest as TikTok passthrough options.
    const {
      apiKey,
      identify: _identify,
      deleteOnRevoke: _deleteOnRevoke,
      auto_config: autoConfig,
      _state: _existingState,
      ...passthrough
    } = settings;
    if (autoConfig !== undefined)
      warn(
        collector,
        logger,
        id,
        'config',
        'TikTok has no auto_config load option: Automatic Advanced Matching is switched in Events Manager',
        {},
      );

    // walkerOS sends the page views: TikTok's own on history changes would
    // double them.
    const loadOptions: Record<string, unknown> = {
      historyObserver: false,
      ...passthrough,
    };

    // A pixel loaded already (by the page's base code or another TikTok
    // destination) keeps its queue and the options it was loaded with.
    const loaded = ttq._o?.[apiKey] ?? (pageLoader ? {} : undefined);
    if (loaded) {
      const unapplied = Object.keys(passthrough).filter(
        (key) => loaded[key] !== passthrough[key],
      );
      if (unapplied.length)
        throw new StepError(
          `TikTok pixel loaded already without the settings ${unapplied.join(', ')}: set them in the ttq.load that loads it`,
          { code: 'config' },
        );
    } else if (isOwnQueue(ttq))
      // walkerOS's queue: its load would insert a loader, while the
      // destination's script is vendor()'s, or none with loadScript false.
      register(ttq, apiKey, loadOptions);
    else
      await stepCall(
        () => ttq.load(apiKey, loadOptions),
        'vendor-not-ready',
        'TikTok load call failed',
      );

    // Initialize runtime state. Identity is resolved on first push.
    const _state: RuntimeState = { lastIdentity: {} };
    return { ...config, settings: { ...settings, _state } };
  },

  async push(event, context) {
    const { config, rule, env, collector, logger, id } = context;
    vendor(config, env).check();
    const ttq = getTTQ(env);
    const settings: Partial<Settings> = config.settings || {};
    // Sends go through ttq.instance(apiKey): ttq.track and ttq.identify
    // report to every pixel on the page.
    const { apiKey = '' } = settings;
    const mappingSettings: Mapping = rule?.settings || {};

    const state: RuntimeState = settings._state || {};

    // Identity - rule-level override wins over destination-level.
    // Resolved and diffed against runtime state; only changes fire
    // identify(). Order: identify BEFORE track so Advanced Matching
    // is set for the conversion event.
    const identifyMapping = mappingSettings.identify ?? settings.identify;
    if (identifyMapping !== undefined) {
      const resolved = await getMappingValue(event, identifyMapping, {
        collector,
      });
      const { identity, kept, crossed } = isObject(resolved)
        ? await applyIdentify(ttq, apiKey, resolved, state.lastIdentity)
        : { kept: [], crossed: [] };
      if (identity) state.lastIdentity = identity;
      else skipped(logger, event, 'identify', 'identify');
      if (kept.length)
        warn(
          collector,
          logger,
          id,
          'identity-kept',
          'TikTok keeps earlier Advanced Matching values: the Pixel merges each identify',
          { event: event.name, mappingKey: kept.join(', ') },
        );
      if (crossed.length)
        warn(
          collector,
          logger,
          id,
          'mapping',
          'TikTok sends mapped values past its documented types',
          { event: event.name, mappingKey: crossed.join(', ') },
        );
    }

    // Default track, a page view without a rule name as TikTok's Pageview.
    // rule.silent suppresses the call entirely (e.g., for rules that are
    // identify-only).
    if (rule?.silent !== true) {
      const params: Record<string, unknown> =
        mappedData(context, { object: true }).data ?? {};

      if (event.name === 'page view' && !isString(rule?.name))
        pixelCall(
          () =>
            Object.keys(params).length
              ? ttq.instance(apiKey).page(params)
              : ttq.instance(apiKey).page(),
          'TikTok page failed',
        );
      else {
        const eventName = isString(rule?.name) ? rule.name : event.name;
        pixelCall(
          () =>
            ttq
              .instance(apiKey)
              .track(eventName, params, { event_id: event.id }),
          'TikTok track failed',
        );
      }
    }

    // A silent rule whose identify resolves nothing (or an identity that is
    // already current) sends nothing: a declared skip, not a failure.
    // Persist runtime state mutations. walkerOS destinations are
    // long-lived singletons so mutating settings in place is safe and
    // matches the Snowplow precedent.
    settings._state = state;
  },

  // The destination's required consent decides on the whole consent state,
  // as it gates the pushes, and only a change that names a required key
  // reaches TikTok's consent mode: a grant sends what the Pixel holds, a
  // revocation holds its reports, or with deleteOnRevoke stops them and
  // deletes the person's earlier website data at TikTok.
  async on(type, { config, data, env, collector }) {
    const required = config.consent;
    if (type !== 'consent' || !required || !isObject(data)) return;
    if (!Object.keys(required).some((key) => key in data)) return;

    const ttq = getTTQ(env);
    const method =
      getGrantedConsent(required, collector.consent) !== false
        ? 'grantConsent'
        : isObject(config.settings) && config.settings.deleteOnRevoke === true
          ? 'revokeConsent'
          : 'holdConsent';
    await stepCall(
      () => consentCall(ttq, method),
      'consent-not-applied',
      'TikTok did not take the consent update',
    );
  },
};

export default destinationTikTok;
