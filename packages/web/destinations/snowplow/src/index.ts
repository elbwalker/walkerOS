import type { WalkerOS } from '@walkeros/core';
import type {
  AnonymousTrackingConfig,
  CodeBasedPlugin,
  ConsentConfig,
  Settings,
  Destination,
  Env,
  RuntimeState,
  SnowplowAdapter,
  SnowplowFunction,
} from './types';
import type { BrowserPlugin } from '@snowplow/browser-tracker-core';
import {
  isUrlBasedPlugin,
  isCodeBasedPlugin,
  deriveEnableMethod,
} from './types';
import { DEFAULT_SCRIPT_URL, setup } from './setup';
import { pushSnowplowEvent } from './push';
import {
  createQueueAdapter,
  createBrowserTrackerAdapter,
  missingTrackerFunctions,
  trackerOptions,
} from './adapter';
import {
  getGrantedConsent,
  isObject,
  mappedData,
  reportCause,
  StepError,
  stepCall,
  stepId,
} from '@walkeros/core';
import { claimVendorAccount, getEnv, loadVendor } from '@walkeros/web-core';

// Types
export * as DestinationSnowplow from './types';

// Schema constants for user convenience
export {
  SCHEMAS,
  ACTIONS,
  WEB_SCHEMAS,
  CONSENT_SCHEMAS,
  MEDIA_SCHEMAS,
  MEDIA_ACTIONS,
} from './types';

/**
 * The sp.js script `loadVendor` injects with `loadScript`. The snowplow
 * function replays its own queue, so it is called synchronously and only a
 * failed script is reported.
 */
function vendor(
  config: { loadScript?: boolean; timeout?: number; settings?: Settings },
  env?: Env,
) {
  return loadVendor(
    config.loadScript && !config.settings?.tracker
      ? config.settings?.scriptUrl || DEFAULT_SCRIPT_URL
      : undefined,
    () => getEnv<Env>(env).window.snowplow,
    { timeout: config.timeout, document: getEnv<Env>(env).document },
  );
}

/**
 * The senders a URL plugin's enable method starts, each with the call that
 * stops it (tracker and plugins 4.8.1). An empty entry is a sender without
 * an off switch: a revocation cannot stop it.
 */
const OFF_SWITCHES = new Map<string, string | undefined>([
  ['enableLinkClickTracking', 'disableLinkClickTracking'],
  ['enableFormTracking', 'disableFormTracking'],
  ['enableButtonClickTracking', 'disableButtonClickTracking'],
  ['enableYouTubeTracking', 'disableYouTubeTracking'],
  ['enableErrorTracking', undefined],
  ['enableFocalMeterIntegration', undefined],
]);

/**
 * Follows the destination's required consent with the senders that run
 * outside walkerOS's pushes. A revocation calls disableActivityTracking
 * (when activityTracking is set) and the off switch of every sp.js URL
 * plugin listed in OFF_SWITCHES; the next grant enables them again with
 * their options. A listed plugin without an off switch (error tracking,
 * FocalMeter) fails the revocation with `consent-not-applied`. Other
 * plugins are left as they are. The required consent decides on the whole
 * consent state, as it gates the pushes, and only a change that names a
 * required key counts.
 */
async function followConsent(
  settings: Partial<Settings>,
  required: WalkerOS.Consent | undefined,
  change: WalkerOS.AnyObject,
  consent: WalkerOS.Consent,
): Promise<void> {
  const state = settings._state;
  const adapter = state?.adapter;
  if (!state || !adapter || !required) return;
  if (!Object.keys(required).some((key) => key in change)) return;

  const granted = getGrantedConsent(required, consent) !== false;
  if (granted !== Boolean(state.paused)) return;

  const senders = (settings.plugins ?? [])
    .filter(isUrlBasedPlugin)
    .flatMap((plugin) => {
      const enable = plugin.enableMethod ?? deriveEnableMethod(plugin.name[1]);
      return OFF_SWITCHES.has(enable)
        ? [{ plugin, enable, disable: OFF_SWITCHES.get(enable) }]
        : [];
    });
  const { activityTracking } = settings;

  await stepCall(
    () => {
      if (activityTracking) {
        if (granted) adapter.enableActivityTracking(activityTracking);
        else adapter.disableActivityTracking();
      }
      for (const { plugin, enable, disable } of senders) {
        if (!disable) continue;
        if (!granted) adapter.call(disable);
        else if (plugin.options) adapter.call(enable, plugin.options);
        else adapter.call(enable);
      }
    },
    'consent-not-applied',
    'Snowplow did not take the consent update',
  );
  state.paused = !granted;

  const unstoppable = senders.filter(({ disable }) => !disable);
  if (!granted && unstoppable.length)
    throw new StepError(
      `Snowplow ${unstoppable.map(({ plugin }) => plugin.name[1]).join(', ')} has no off switch, so it keeps sending after a revocation`,
      { code: 'consent-not-applied' },
    );
}

/**
 * Records the person's whole consent through the Enhanced Consent plugin,
 * listing the scopes granted: allow when every required scope is granted,
 * selected when some are. A no sends no record, unless recordDenial is set:
 * then the tracker turns anonymous with server anonymisation first and
 * records a withdrawal after an earlier grant, a denial otherwise. The next
 * grant ends the anonymous tracking.
 */
async function recordConsent(
  config: ConsentConfig,
  state: RuntimeState,
  adapter: SnowplowAdapter,
  consent: WalkerOS.Consent,
  reportNotSent: (message: string) => void,
): Promise<void> {
  const scopes = Object.keys(consent)
    .filter((scope) => consent[scope] === true)
    .sort();
  const required = config.required ?? Object.keys(consent);
  const granted = required.filter((scope) => consent[scope] === true);
  const params = {
    basisForProcessing: config.basisForProcessing || 'consent',
    consentUrl: config.consentUrl,
    consentVersion: config.consentVersion,
    domainsApplied: config.domainsApplied,
    gdprApplies: config.gdprApplies,
    consentScopes: scopes,
  };

  if (!granted.length && !config.recordDenial) return;
  // consent_preferences requires at least one scope
  if (!granted.length && !scopes.length)
    return reportNotSent('Snowplow records no denial without a granted scope');

  await stepCall(
    () => {
      if (granted.length) {
        if (state.anonymised) adapter.disableAnonymousTracking();
        state.anonymised = false;
        state.consentGranted = true;
        if (granted.length === required.length)
          adapter.trackConsentAllow(params);
        else adapter.trackConsentSelected(params);
        return;
      }
      adapter.enableAnonymousTracking({
        options: { withServerAnonymisation: true },
      });
      state.anonymised = true;
      if (state.consentGranted) adapter.trackConsentWithdrawn(params);
      else adapter.trackConsentDeny(params);
    },
    'consent-not-applied',
    'Snowplow did not take the consent update',
  );
}

/** The page's sp.js function, which the exported helpers call. */
function spJs(helper: string, env?: Env): SnowplowFunction {
  const snowplow = getEnv<Env>(env).window.snowplow;
  if (!snowplow)
    throw new StepError(`Snowplow ${helper} needs sp.js`, { code: 'config' });
  return snowplow;
}

/** A plugin factory, called with its config or without one. */
function isFactory(
  code: CodeBasedPlugin['code'],
): code is (...args: unknown[]) => BrowserPlugin {
  return typeof code === 'function';
}

/**
 * Clear all user data (cookies and local storage)
 *
 * Call this when a user withdraws consent or logs out to remove
 * all Snowplow identifiers (domain_userid, session cookies, etc.).
 * Needs sp.js.
 *
 * @param env - Optional environment override for testing
 *
 * @example
 * ```typescript
 * import { clearUserData } from '@walkeros/web-destination-snowplow';
 *
 * // When user withdraws consent
 * clearUserData();
 * ```
 */
export function clearUserData(env?: Env): void {
  spJs('clearUserData', env)('clearUserData');
}

/**
 * Enable anonymous tracking mode
 *
 * Call this to start anonymous tracking after initialization.
 * Useful when consent state changes during the session. Needs sp.js.
 *
 * @param options - Optional configuration for anonymous tracking, sent as
 *   Snowplow's options, with stateStorageStrategy beside them
 * @param env - Optional environment override for testing
 *
 * @example
 * ```typescript
 * import { enableAnonymousTracking } from '@walkeros/web-destination-snowplow';
 *
 * // Enable with server anonymisation
 * enableAnonymousTracking({ withServerAnonymisation: true });
 * ```
 */
export function enableAnonymousTracking(
  options: AnonymousTrackingConfig & {
    stateStorageStrategy?: NonNullable<Settings['stateStorageStrategy']>;
  } = {},
  env?: Env,
): void {
  const snowplow = spJs('enableAnonymousTracking', env);
  const { stateStorageStrategy, ...anonymous } = options;
  const config = {
    ...(Object.keys(anonymous).length > 0 && { options: anonymous }),
    ...(stateStorageStrategy && { stateStorageStrategy }),
  };
  if (Object.keys(config).length > 0)
    snowplow('enableAnonymousTracking', config);
  else snowplow('enableAnonymousTracking');
}

/**
 * Disable anonymous tracking mode
 *
 * Call this to resume normal tracking after anonymous mode.
 * Useful when a user grants consent during the session. Needs sp.js.
 *
 * @param stateStorageStrategy - Optional storage strategy for state
 * @param env - Optional environment override for testing
 *
 * @example
 * ```typescript
 * import { disableAnonymousTracking } from '@walkeros/web-destination-snowplow';
 *
 * // Resume normal tracking
 * disableAnonymousTracking();
 * ```
 */
export function disableAnonymousTracking(
  stateStorageStrategy?:
    | 'cookieAndLocalStorage'
    | 'cookie'
    | 'localStorage'
    | 'none',
  env?: Env,
): void {
  const snowplow = spJs('disableAnonymousTracking', env);
  if (stateStorageStrategy) {
    snowplow('disableAnonymousTracking', { stateStorageStrategy });
  } else {
    snowplow('disableAnonymousTracking');
  }
}

/**
 * Snowplow destination for walkerOS
 *
 * Sends events to Snowplow Analytics using the browser tracker.
 *
 * @example
 * Basic usage
 * ```typescript
 * import { destinationSnowplow } from '@walkeros/web-destination-snowplow';
 *
 * elb('walker destination', destinationSnowplow, {
 *   settings: {
 *     collectorUrl: 'https://collector.example.com',
 *     appId: 'my-app'
 *   }
 * });
 * ```
 *
 * @example
 * With custom tracker name
 * ```typescript
 * elb('walker destination', destinationSnowplow, {
 *   settings: {
 *     collectorUrl: 'https://collector.example.com',
 *     appId: 'my-app',
 *     trackerName: 'myTracker'
 *   }
 * });
 * ```
 */
export const destinationSnowplow: Destination = {
  type: 'snowplow',

  config: {},

  /**
   * Initialize the Snowplow tracker
   *
   * Creates a new tracker instance with the provided configuration.
   * Supports two modes:
   * - `tracker`: Browser-tracker mode with imported functions (npm packages)
   * - Script-based: Load sp.js script and use command queue (JavaScript tag)
   *
   * @param context - Initialization context
   * @returns Updated configuration
   */
  async init({ config, env, id, logger, collector }) {
    const { settings = {} } = config;
    const { collectorUrl, tracker: trackerFunctions } = settings;

    // Required collector URL
    if (!collectorUrl)
      throw new StepError('Snowplow needs settings.collectorUrl', {
        code: 'config',
      });

    const step = stepId('destination', id);
    // consent_preferences requires these fields; the plugin fills none
    const { consent } = settings;
    if (
      consent &&
      !(consent.consentUrl && consent.consentVersion && consent.domainsApplied)
    )
      throw new StepError(
        'Snowplow settings.consent needs consentUrl, consentVersion and domainsApplied',
        { code: 'config' },
      );
    if (consent && consent.consentVersion.length > 16)
      reportCause(
        collector,
        logger,
        { step, code: 'mapping' },
        'Snowplow consentVersion exceeds 16 characters',
        { mappingKey: 'consent.consentVersion' },
        'warn',
      );

    // Named after the destination, so the page's own sp.js tracker (often
    // sp) and every other destination keep theirs
    const trackerName = settings.trackerName || id;
    const trackerConfig = trackerOptions(settings, ({ status, willRetry }) =>
      reportCause(
        collector,
        logger,
        { step, code: 'transport', status },
        willRetry
          ? 'Snowplow collector request failed, retried'
          : 'Snowplow collector refused a request',
        {},
        willRetry ? 'warn' : 'error',
      ),
    );
    const plugins = settings.plugins ?? [];

    if (trackerFunctions) {
      // Browser-tracker mode: use imported functions directly
      if (!trackerFunctions.newTracker)
        throw new StepError(
          'tracker.newTracker is required for browser-tracker mode',
          { code: 'config' },
        );
      if (!trackerFunctions.trackSelfDescribingEvent)
        throw new StepError(
          'tracker.trackSelfDescribingEvent is required for browser-tracker mode',
          { code: 'config' },
        );
      // URL plugins load through sp.js, which this mode does not use.
      const urlPlugins = plugins.filter(isUrlBasedPlugin);
      if (urlPlugins.length)
        throw new StepError(
          `Snowplow loads the URL plugins in settings.plugins (${urlPlugins.map((plugin) => plugin.name[1]).join(', ')}) only with sp.js, not with settings.tracker: load them on your own tracker, or drop settings.tracker so walkerOS loads them`,
          { code: 'config' },
        );
      const missing = missingTrackerFunctions(settings, trackerFunctions);
      if (missing.length)
        throw new StepError(
          `Snowplow settings.tracker lacks ${missing.join(', ')}`,
          { code: 'config' },
        );
    } else if (plugins.some((plugin) => !isUrlBasedPlugin(plugin)))
      // sp.js's addPlugin refuses a plugin object
      throw new StepError(
        'Snowplow takes code and BrowserPlugin plugins only with settings.tracker',
        { code: 'config' },
      );

    // Snowplow ignores a second newTracker with a taken name, and its setup with it
    claimVendorAccount(
      'snowplow:' + trackerName,
      collectorUrl,
      getEnv(env).document,
      trackerConfig,
    );

    let tracker: SnowplowAdapter;

    if (trackerFunctions) {
      // Initialize tracker
      await stepCall(
        () =>
          trackerFunctions.newTracker(trackerName, collectorUrl, trackerConfig),
        'vendor-not-ready',
        'Snowplow newTracker failed',
      );

      // Create adapter from functions
      tracker = createBrowserTrackerAdapter(trackerFunctions, trackerName);
    } else {
      // URL-based mode: load sp.js script
      const snowplow = setup(env);
      if (!snowplow)
        throw new StepError('Snowplow not ready: window is missing', {
          code: 'vendor-not-ready',
        });

      // The script, once per page; a failed one is reported by each push
      vendor({ ...config, settings }, env);

      // Initialize tracker via queue
      await stepCall(
        () => snowplow('newTracker', trackerName, collectorUrl, trackerConfig),
        'vendor-not-ready',
        'Snowplow newTracker failed',
      );

      tracker = createQueueAdapter(snowplow, trackerName);
    }

    // Enable activity tracking if configured
    if (settings.activityTracking) {
      const activityTracking = settings.activityTracking;
      await stepCall(
        () => tracker.enableActivityTracking(activityTracking),
        'vendor-not-ready',
        'Snowplow enableActivityTracking failed',
      );
    }

    await stepCall(
      () => {
        // Load plugins
        for (const plugin of plugins) {
          if (isUrlBasedPlugin(plugin)) {
            // URL-based plugin (sp.js approach only)
            tracker.call('addPlugin', plugin.url, plugin.name);
            const enableMethod =
              plugin.enableMethod ?? deriveEnableMethod(plugin.name[1]);
            if (plugin.options) {
              tracker.call(enableMethod, plugin.options);
            } else {
              tracker.call(enableMethod);
            }
          } else if (isCodeBasedPlugin(plugin)) {
            // A factory always runs, with its config or without one
            const { code } = plugin;
            const instance = !isFactory(code)
              ? code
              : plugin.config
                ? code(plugin.config)
                : code();
            tracker.addPlugin({ plugin: instance });
          } else {
            // BrowserPlugin instance
            tracker.addPlugin({ plugin });
          }
        }

        // Register global contexts
        if (settings.globalContexts && settings.globalContexts.length > 0) {
          tracker.addGlobalContexts(settings.globalContexts);
        }

        // Track page view on init if configured
        if (settings.trackPageView) {
          tracker.trackPageView();
        }
      },
      'vendor-not-ready',
      'Snowplow setup call failed',
    );

    // Store adapter in runtime state
    const _state: RuntimeState = { step, adapter: tracker };
    const updatedSettings = { ...settings, _state };

    return { ...config, settings: updatedSettings };
  },

  /**
   * Process and send an event to Snowplow
   *
   * Transforms the walkerOS event using the mapping configuration and
   * sends it as a Snowplow ecommerce self-describing event.
   *
   * @param event - The walkerOS event to process
   * @param context - Push context with config, data, rule, and env
   */
  async push(event, context) {
    const { config, env, rule = {}, logger, collector } = context;
    vendor(config, env as Env | undefined).check();

    const eventMapping = rule.settings || {};
    const { data } = mappedData(context, { object: true });
    await stepCall(
      () =>
        pushSnowplowEvent(
          event,
          eventMapping,
          data,
          collector,
          rule.name,
          config,
          logger,
          rule.silent === true,
          rule.remove,
        ),
      'transport',
      'Snowplow call failed',
    );
  },

  /**
   * Handle lifecycle events (consent, session, ready, run)
   *
   * Follows the required consent with the tracker's own senders, and with
   * settings.consent records the consent through the Enhanced Consent
   * plugin (recordConsent).
   *
   * @param type - The event type ('consent', 'session', 'ready', 'run')
   * @param context - The destination context with config, data, env, logger
   */
  async on(type, context) {
    // Only handle consent events
    if (type !== 'consent' || !isObject(context.data)) return;

    const consent = context.data;
    // `on` runs with the runtime (non-generic) context, so config.settings and
    // env surface as the loose base types. Narrowing them to the destination's
    // own Settings/Env needs a core-types change to make `on` generic over
    // Types; tracked as a follow-up. These two `as` casts are that boundary.
    const settings = (context.config?.settings || {}) as Partial<Settings>;

    // Activity pings and the plugin senders with an off switch follow the
    // destination's required consent
    await followConsent(
      settings,
      context.config.consent,
      consent,
      context.collector.consent,
    );

    const state = settings._state;
    const adapter = state?.adapter;
    if (!settings.consent || !state || !adapter) return;

    // The whole consent state decides, not the command's change alone
    await recordConsent(
      settings.consent,
      state,
      adapter,
      context.collector.consent,
      (message) =>
        reportCause(
          context.collector,
          context.logger,
          { step: state.step, code: 'not-sent' },
          message,
          {},
        ),
    );
  },
};

export default destinationSnowplow;
