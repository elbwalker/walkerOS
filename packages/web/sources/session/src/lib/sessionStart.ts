import type { Collector, WalkerOS, On, ClickIdEntry } from '@walkeros/core';
import type { SessionStorageConfig } from './sessionStorage';
import { clearSessionStorage, sessionStorage } from './sessionStorage';
import { sessionWindow } from './sessionWindow';
import { getGrantedConsent, isArray } from '@walkeros/core';

export interface SessionConfig extends SessionStorageConfig {
  clickIds?: ClickIdEntry[];
  consent?: string | string[];
  storage?: boolean;
  cb?: SessionCallback | false;
  collector?: Collector.Instance;
}

export type SessionFunction = typeof sessionStorage | typeof sessionWindow;
export type SessionCallback = (
  session: Collector.SessionData,
  collector: Collector.Instance | undefined,
  defaultCb: SessionCallback,
) => void;

export function sessionStart(
  config: SessionConfig = {},
): Collector.SessionData | void {
  const { cb, consent, collector, storage } = config;
  const sessionFn: SessionFunction = storage ? sessionStorage : sessionWindow;

  // Consent
  if (consent) {
    const consentHandler = onConsentFn(config, cb);

    const consentConfig = (
      isArray(consent) ? consent : [consent]
    ).reduce<On.ConsentRule>(
      (acc, key) => ({ ...acc, [key]: consentHandler }),
      {},
    );
    // Register consent handlers with the collector
    if (collector) {
      collector.command('on', { type: 'consent', rules: consentConfig });
    }
    // No fallback - session source always provides collector
  } else {
    // just do it
    return callFuncAndCb(sessionFn(config), collector, cb);
  }
}

function callFuncAndCb(
  session: Collector.SessionData,
  collector?: Collector.Instance,
  cb?: SessionCallback | false,
) {
  if (cb === false) return session; // Callback is disabled
  if (!cb) cb = defaultCb; // Default callback if none is provided
  return cb(session, collector, defaultCb);
}

function onConsentFn(
  config: SessionConfig,
  cb?: SessionCallback | false,
): On.ConsentFn {
  // A page load has one landing per mode. Once a mode has detected, later
  // consent changes in that mode pass isStart: false, while a first switch
  // from window to storage still detects with the landing's marketing data.
  const detected = { window: false, storage: false };
  let active = false; // Storage mode ran and its consent still holds

  const func: On.ConsentFn = (consent, context) => {
    // The source's own collector interface (its pipeline) when it has one,
    // as on the ungated path; the rule's collector otherwise.
    const collector = config.collector ?? context.collector;

    let storage = false; // Window by default

    if (config.consent) {
      const consentKeys = (
        isArray(config.consent) ? config.consent : [config.consent]
      ).reduce<WalkerOS.Consent>((acc, key) => ({ ...acc, [key]: true }), {});

      // The rule gets only the changed keys, another one may still be granted
      const state = { ...context.collector.consent, ...consent };
      if (getGrantedConsent(consentKeys, state))
        // Use storage if consent is granted
        storage = true;
    }

    // Withdrawn on this page. Without a grant before it, a denial can be a
    // default that the visitor's stored choice replaces a moment later.
    if (active && !storage) {
      if (cb !== false)
        collector.command('user', { session: undefined, device: undefined });
      clearSessionStorage(config);
    }
    active = storage;

    // Storage mode has used the landing for both modes
    const mode = storage ? 'storage' : 'window';
    const modeConfig =
      detected.storage || detected[mode]
        ? { ...config, isStart: false }
        : config;
    detected[mode] = true;

    const sessionFn: SessionFunction = storage ? sessionStorage : sessionWindow;
    callFuncAndCb(sessionFn(modeConfig), collector, cb);
  };

  return func;
}

const defaultCb: SessionCallback = (
  session,
  collector,
): Collector.SessionData => {
  const user: WalkerOS.User = {};

  // User ids only in storage mode; a window session id lives in session start data.id
  if (session.storage && session.id) user.session = session.id;
  if (session.storage && session.device) user.device = session.device;

  // Set user IDs and broadcast session data
  if (collector) {
    collector.command('user', user);
    collector.command('session', session);
  }
  // No fallback - session source always provides collector

  if (session.isStart) {
    // Convert session start to an event object
    if (collector) {
      collector.push({
        name: 'session start',
        data: session,
      });
    }
    // No fallback - session source always provides collector
  }

  return session;
};
