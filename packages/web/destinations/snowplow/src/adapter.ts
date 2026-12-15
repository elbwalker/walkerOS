import type {
  SnowplowAdapter,
  SnowplowFunction,
  TrackerFunctions,
  SelfDescribingEvent,
} from './types';
import type {
  ActivityTrackingConfiguration,
  BrowserPlugin,
} from '@snowplow/browser-tracker-core';
import { StepError } from '@walkeros/core';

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
    setUserId(userId?: string | null) {
      queue('setUserId', userId);
    },
    enableActivityTracking(config: ActivityTrackingConfiguration) {
      queue('enableActivityTracking', config);
    },
    disableActivityTracking() {
      queue('disableActivityTracking');
    },
    addPlugin(config: { plugin: BrowserPlugin } | [string, [string, string]]) {
      if (Array.isArray(config)) {
        // URL-based plugin: [url, [namespace, constructor]]
        queue('addPlugin', config[0], config[1]);
      } else {
        // Code-based plugin: { plugin: BrowserPlugin }
        queue('addPlugin', config);
      }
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
 * Functions are passed via settings.tracker with $code: references.
 */
export function createBrowserTrackerAdapter(
  functions: TrackerFunctions,
  trackerName: string,
): SnowplowAdapter {
  const trackers = [trackerName];

  return {
    trackPageView(event?: Record<string, unknown>) {
      if (functions.trackPageView) {
        functions.trackPageView(event, trackers);
      }
    },
    trackSelfDescribingEvent(event: SelfDescribingEvent) {
      functions.trackSelfDescribingEvent(event, trackers);
    },
    trackStructEvent(event: Record<string, unknown>) {
      if (functions.trackStructEvent) {
        functions.trackStructEvent(event, trackers);
      }
    },
    setUserId(userId?: string | null) {
      if (functions.setUserId) {
        functions.setUserId(userId, trackers);
      }
    },
    enableActivityTracking(config: ActivityTrackingConfiguration) {
      if (functions.enableActivityTracking) {
        functions.enableActivityTracking(config, trackers);
      }
    },
    disableActivityTracking() {
      // Page pings keep going without it: the revocation cannot be applied.
      if (!functions.disableActivityTracking)
        throw new StepError(
          'Snowplow tracker.disableActivityTracking is missing, so activity pings continue after a revocation',
          { code: 'consent-not-applied' },
        );
      functions.disableActivityTracking(trackers);
    },
    addPlugin(config: { plugin: BrowserPlugin } | [string, [string, string]]) {
      if (functions.addPlugin && !Array.isArray(config)) {
        functions.addPlugin(config, trackers);
      }
      // URL-based plugins not supported in browser-tracker mode
    },
    addGlobalContexts(contexts: unknown[]) {
      if (functions.addGlobalContexts) {
        functions.addGlobalContexts(contexts, trackers);
      }
    },
    clearUserData(config?: Record<string, unknown>) {
      if (functions.clearUserData) {
        functions.clearUserData(config, trackers);
      }
    },
    enableAnonymousTracking(config?: Record<string, unknown>) {
      if (functions.enableAnonymousTracking) {
        functions.enableAnonymousTracking(config, trackers);
      }
    },
    disableAnonymousTracking(config?: Record<string, unknown>) {
      if (functions.disableAnonymousTracking) {
        functions.disableAnonymousTracking(config, trackers);
      }
    },
    trackConsentAllow(params: Record<string, unknown>) {
      if (functions.trackConsentAllow) {
        functions.trackConsentAllow(params, trackers);
      }
    },
    trackConsentDeny(params: Record<string, unknown>) {
      if (functions.trackConsentDeny) {
        functions.trackConsentDeny(params, trackers);
      }
    },
    trackConsentSelected(params: Record<string, unknown>) {
      if (functions.trackConsentSelected) {
        functions.trackConsentSelected(params, trackers);
      }
    },
    setPageType(page: { type: string; language?: string; locale?: string }) {
      if (functions.setPageType) {
        functions.setPageType(page, trackers);
      }
    },
    call(method: string, ...args: unknown[]) {
      // In browser-tracker mode, arbitrary method calls are not supported
      // URL-based plugins that need enable methods won't work here
    },
  };
}
