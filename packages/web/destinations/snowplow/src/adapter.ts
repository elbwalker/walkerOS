import type { WalkerOS } from '@walkeros/core';
import type {
  Settings,
  SnowplowAdapter,
  SnowplowFunction,
  TrackerFunctions,
  SelfDescribingEvent,
} from './types';
import type {
  ActivityTrackingConfiguration,
  BrowserPlugin,
  RequestFailure,
} from '@snowplow/browser-tracker-core';
import { StepError } from '@walkeros/core';
import { isUrlBasedPlugin } from './types';

/**
 * The browser-tracker functions each setting calls: init fails when one is
 * not in settings.tracker.
 */
const NEEDED: Array<
  [(settings: Settings) => unknown, (keyof TrackerFunctions)[]]
> = [
  [
    (settings) => settings.trackPageView || settings.pageViewEvent,
    ['trackPageView'],
  ],
  [(settings) => settings.userId, ['setUserId']],
  [(settings) => settings.page, ['setPageType']],
  [
    (settings) => settings.activityTracking,
    ['enableActivityTracking', 'disableActivityTracking'],
  ],
  [
    (settings) => settings.plugins?.some((plugin) => !isUrlBasedPlugin(plugin)),
    ['addPlugin'],
  ],
  [(settings) => settings.globalContexts?.length, ['addGlobalContexts']],
  [
    (settings) => settings.consent,
    ['trackConsentAllow', 'trackConsentSelected'],
  ],
  [
    (settings) => settings.consent?.recordDenial,
    [
      'enableAnonymousTracking',
      'disableAnonymousTracking',
      'trackConsentDeny',
      'trackConsentWithdrawn',
    ],
  ],
];

/** The functions the settings call that settings.tracker lacks. */
export function missingTrackerFunctions(
  settings: Settings,
  functions: TrackerFunctions,
): string[] {
  return NEEDED.filter(([uses]) => uses(settings))
    .flatMap(([, names]) => names)
    .filter((name) => !functions[name]);
}

/** The newTracker options of both modes. */
export function trackerOptions(
  settings: Settings,
  onRequestFailure: (failure: RequestFailure) => void,
): Record<string, unknown> {
  return {
    appId: settings.appId || 'walkerOS',
    platform: settings.platform || 'web',
    discoverRootDomain: settings.discoverRootDomain,
    cookieSameSite: settings.cookieSameSite,
    appVersion: settings.appVersion,
    contexts: settings.contexts,
    anonymousTracking: settings.anonymousTracking,
    respectDoNotTrack: settings.respectDoNotTrack,
    stateStorageStrategy: settings.stateStorageStrategy,
    cookieDomain: settings.cookieDomain,
    cookieLifetime: settings.cookieLifetime,
    onRequestFailure,
  };
}

/**
 * Create adapter from sp.js command queue (window.snowplow)
 *
 * Wraps the command queue pattern to match SnowplowAdapter interface.
 */
export function createQueueAdapter(
  snowplow: SnowplowFunction,
  trackerName: string,
): SnowplowAdapter {
  // Without the suffix sp.js runs the command on every tracker on the page
  const queue = (method: string, ...args: unknown[]) =>
    snowplow(`${method}:${trackerName}`, ...args);

  return {
    trackPageView(event?: Record<string, unknown>) {
      if (event) {
        queue('trackPageView', event);
      } else {
        queue('trackPageView');
      }
    },
    trackSelfDescribingEvent(event: SelfDescribingEvent) {
      queue('trackSelfDescribingEvent', event);
    },
    trackStructEvent(event: Record<string, unknown>) {
      queue('trackStructEvent', event);
    },
    setUserId(userId: WalkerOS.Property | null) {
      queue('setUserId', userId);
    },
    enableActivityTracking(config: ActivityTrackingConfiguration) {
      queue('enableActivityTracking', config);
    },
    disableActivityTracking() {
      queue('disableActivityTracking');
    },
    addPlugin(config: { plugin: BrowserPlugin }) {
      queue('addPlugin', config);
    },
    addGlobalContexts(contexts: unknown[]) {
      queue('addGlobalContexts', contexts);
    },
    clearUserData(config?: Record<string, unknown>) {
      if (config) {
        queue('clearUserData', config);
      } else {
        queue('clearUserData');
      }
    },
    enableAnonymousTracking(config?: Record<string, unknown>) {
      if (config) {
        queue('enableAnonymousTracking', config);
      } else {
        queue('enableAnonymousTracking');
      }
    },
    disableAnonymousTracking(config?: Record<string, unknown>) {
      if (config) {
        queue('disableAnonymousTracking', config);
      } else {
        queue('disableAnonymousTracking');
      }
    },
    trackConsentAllow(params: Record<string, unknown>) {
      queue('trackConsentAllow', params);
    },
    trackConsentDeny(params: Record<string, unknown>) {
      queue('trackConsentDeny', params);
    },
    trackConsentSelected(params: Record<string, unknown>) {
      queue('trackConsentSelected', params);
    },
    trackConsentWithdrawn(params: Record<string, unknown>) {
      queue('trackConsentWithdrawn', params);
    },
    setPageType(page: { type: string; language?: string; locale?: string }) {
      queue('setPageType', page);
    },
    call(method: string, ...args: unknown[]) {
      queue(method, ...args);
    },
  };
}

/**
 * Create adapter from browser-tracker module functions
 *
 * Wraps individual imported functions to match SnowplowAdapter interface.
 * Functions are passed via settings.tracker with $code: references. A
 * function settings.tracker lacks fails the call with `config`.
 */
export function createBrowserTrackerAdapter(
  functions: TrackerFunctions,
  trackerName: string,
): SnowplowAdapter {
  const trackers = [trackerName];
  const fn = <K extends keyof TrackerFunctions>(
    name: K,
  ): NonNullable<TrackerFunctions[K]> => {
    const found = functions[name];
    if (!found)
      throw new StepError(`Snowplow settings.tracker.${name} is missing`, {
        code: 'config',
      });
    return found;
  };

  return {
    trackPageView: (event) => fn('trackPageView')(event, trackers),
    trackSelfDescribingEvent: (event) =>
      functions.trackSelfDescribingEvent(event, trackers),
    trackStructEvent: (event) => fn('trackStructEvent')(event, trackers),
    setUserId: (userId) => fn('setUserId')(userId, trackers),
    enableActivityTracking: (config) =>
      fn('enableActivityTracking')(config, trackers),
    disableActivityTracking: () => fn('disableActivityTracking')(trackers),
    addPlugin: (config) => fn('addPlugin')(config, trackers),
    addGlobalContexts: (contexts) =>
      fn('addGlobalContexts')(contexts, trackers),
    clearUserData: (config) => fn('clearUserData')(config, trackers),
    enableAnonymousTracking: (config) =>
      fn('enableAnonymousTracking')(config, trackers),
    disableAnonymousTracking: (config) =>
      fn('disableAnonymousTracking')(config, trackers),
    trackConsentAllow: (params) => fn('trackConsentAllow')(params, trackers),
    trackConsentDeny: (params) => fn('trackConsentDeny')(params, trackers),
    trackConsentSelected: (params) =>
      fn('trackConsentSelected')(params, trackers),
    trackConsentWithdrawn: (params) =>
      fn('trackConsentWithdrawn')(params, trackers),
    setPageType: (page) => fn('setPageType')(page, trackers),
    call: (method) => {
      throw new StepError(`Snowplow settings.tracker cannot call ${method}`, {
        code: 'config',
      });
    },
  };
}
