import type { Collector, Logger, WalkerOS } from '@walkeros/core';
import {
  getGrantedConsent,
  getMappingValue,
  isObject,
  isString,
  mappedData,
  reportCause,
  StepError,
  stepCall,
  stepId,
} from '@walkeros/core';
import { claimVendorAccount, getEnv } from '@walkeros/web-core';
import { init as fsInit, FullStory } from '@fullstory/browser';
import type {
  ConsentAction,
  Destination,
  Env,
  FullStorySDK,
  Mapping,
  Settings,
} from './types';

// Types export
export * as DestinationFullStory from './types';

type InitOptions = Parameters<FullStorySDK['init']>[0];
type Identity = Parameters<FullStorySDK['setIdentity']>[0];

/** The name of FullStory's global, which the SDK takes at its one init. */
let namespace = 'FS';

/** The FullStory global where the SDK calls it. */
const sdkGlobal = (): unknown => Reflect.get(getEnv().window, namespace);

/**
 * The one call route for a mapped value outside the SDK's types, which goes
 * to FullStory as mapped.
 */
function fsGlobal(): ((...args: unknown[]) => unknown) | undefined {
  const fs = sdkGlobal();
  return typeof fs === 'function' ? (...args) => fs(...args) : undefined;
}

/** An identity within the SDK's types: uid a string or false, properties an object. */
function typedIdentity(identity: Identity): identity is Identity & {
  uid?: string | false;
  properties?: WalkerOS.AnyObject;
} {
  const { uid, properties } = identity;
  return (
    (uid === undefined || uid === false || isString(uid)) &&
    (properties === undefined || isObject(properties))
  );
}

/** What the SDK throws for a call once its global is gone. */
function notLoaded(): never {
  throw new Error('FullStory is not loaded');
}

/** The real @fullstory/browser functions. */
const realFS: FullStorySDK = {
  init: (options) => {
    namespace = options.namespace ?? 'FS';
    return fsInit(options);
  },
  trackEvent: (opts) =>
    FullStory('trackEvent', {
      name: opts.name,
      properties: opts.properties ?? {},
    }),
  setIdentity: (opts) =>
    typedIdentity(opts)
      ? FullStory('setIdentity', opts)
      : (fsGlobal() ?? notLoaded)('setIdentity', opts),
  setProperties: ({ type, properties }) =>
    isObject(properties)
      ? FullStory('setProperties', { type, properties })
      : (fsGlobal() ?? notLoaded)('setProperties', { type, properties }),
  shutdown: () => FullStory('shutdown'),
  start: () => FullStory('start'),
};

/** What the destinations know of the one FullStory a page runs. */
interface Page {
  /** This destination's SDK inserted fs.js: FullStory did not run before. */
  ownScript?: boolean;
  /** fs.js failed to load: final for the page. */
  failed?: StepError;
  /** The identity last sent, to send each person once. */
  identity?: string;
}

const pages = new WeakMap<object, Page>();

/** The page's FullStory: its global for the real SDK, the mock otherwise. */
function pageOf(fs: FullStorySDK): Page {
  const global = fs === realFS ? sdkGlobal() : undefined;
  const key = typeof global === 'function' ? global : fs;
  let page = pages.get(key);
  if (!page) pages.set(key, (page = {}));
  return page;
}

function isFullStorySDK(value: unknown): value is FullStorySDK {
  return (
    isObject(value) &&
    [
      'init',
      'trackEvent',
      'setIdentity',
      'setProperties',
      'shutdown',
      'start',
    ].every((key) => typeof value[key] === 'function')
  );
}

/**
 * Resolve the FullStory SDK: use the caller-provided mock when available
 * (tests), otherwise fall back to the real @fullstory/browser functions.
 */
function getFS(env: unknown): FullStorySDK {
  const mock = isObject(env) ? env.fullstory : undefined;
  if (mock === undefined) return realFS;
  if (isFullStorySDK(mock)) return mock;
  throw new StepError('env.fullstory is not a FullStory SDK', {
    code: 'config',
  });
}

/** The SDK's init options from the settings. */
function initOptions(settings: unknown): InitOptions | undefined {
  if (!isObject(settings) || !isString(settings.orgId) || !settings.orgId)
    return undefined;
  const options: InitOptions = { orgId: settings.orgId };
  if (isString(settings.host)) options.host = settings.host;
  if (isString(settings.script)) options.script = settings.script;
  if (isString(settings.cookieDomain))
    options.cookieDomain = settings.cookieDomain;
  if (typeof settings.debug === 'boolean') options.debug = settings.debug;
  if (typeof settings.devMode === 'boolean') options.devMode = settings.devMode;
  if (typeof settings.startCaptureManually === 'boolean')
    options.startCaptureManually = settings.startCaptureManually;
  if (isString(settings.namespace)) options.namespace = settings.namespace;
  if (typeof settings.recordCrossDomainIFrames === 'boolean')
    options.recordCrossDomainIFrames = settings.recordCrossDomainIFrames;
  return options;
}

const send = (fn: () => unknown) =>
  stepCall(fn, 'transport', 'FullStory call failed');

/** The table's keys that take an action. */
function keysOf(table: unknown, action: ConsentAction): WalkerOS.Consent {
  return Object.fromEntries(
    Object.entries(isObject(table) ? table : {})
      .filter(([, actions]) => [actions].flat().includes(action))
      .map(([key]) => [key, true]),
  );
}

/**
 * The calls a consent change makes, or none. The destination's required
 * consent always starts and stops capture, as it gates the pushes; the
 * table's actions apply on top.
 */
function consentCalls(
  fs: FullStorySDK,
  table: unknown,
  required: WalkerOS.Consent = {},
  change: Record<string, unknown>,
  state: WalkerOS.Consent,
): Array<() => unknown> {
  const capture = keysOf(table, 'capture');
  const flag = keysOf(table, 'consent');
  const named = (keys: WalkerOS.Consent) =>
    Object.keys(keys).some((key) => key in change);
  const granted = (keys: WalkerOS.Consent) =>
    getGrantedConsent(keys, state) !== false;

  const calls: Array<() => unknown> = [];
  if (named({ ...required, ...capture })) {
    const on = granted(required) && granted(capture);
    calls.push(() => (on ? fs.start() : fs.shutdown()));
  }
  if (named(flag)) {
    const consent = granted(flag);
    calls.push(() => fs.setIdentity({ consent }));
  }
  return calls;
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
  logger.debug(`FullStory skipped ${call}: ${key} resolved to nothing`, {
    event: event.name,
  });
}

/** One WARN for a value sent as mapped outside FullStory's documented type. */
function asMapped(
  collector: Collector.Instance,
  logger: Logger.Instance,
  id: string,
  event: WalkerOS.Event,
  mappingKey: string,
  message: string,
): void {
  reportCause(
    collector,
    logger,
    { step: stepId('destination', id), code: 'mapping' },
    `${message}: sent as mapped`,
    { event: event.name, mappingKey },
    'warn',
  );
}

/** A resolved value that sets nothing: none, or an object without keys. */
const empty = (value: unknown) =>
  value === undefined ||
  value === null ||
  value === '' ||
  (isObject(value) && !Object.keys(value).length);

export const destinationFullStory: Destination = {
  type: 'fullstory',

  config: {},

  // FullStory starts in init, so recording begins at page load.
  async init({ config, env, collector, logger, id }) {
    const options = initOptions(config.settings);
    if (!options)
      throw new StepError('FullStory needs settings.orgId', {
        code: 'config',
      });

    // The page runs one FullStory org, which reads its options once on init
    claimVendorAccount(
      'fullstory',
      options.orgId,
      getEnv<Env>(env).document,
      options,
    );

    const fs = getFS(env);
    // FullStory already on the page reads none of the options.
    const running = (options.namespace ?? 'FS') in getEnv<Env>(env).window;
    await stepCall(
      async () => {
        await fs.init(options);
        const page = pageOf(fs);
        if (page.ownScript === undefined) {
          page.ownScript = !running;
          if (running) {
            for (const setting of Object.keys(options))
              if (setting !== 'startCaptureManually')
                logger.warn(
                  `FullStory ${setting} not applied: FullStory already runs`,
                  { setting },
                );
            if (options.startCaptureManually) {
              logger.warn(
                'FullStory startCaptureManually applied by shutdown',
                {
                  setting: 'startCaptureManually',
                },
              );
              await fs.shutdown();
            }
          }
        }

        // The snippet rejects its Async calls once fs.js failed to load,
        // and FullStory rejects them when it refuses the session; a call
        // made while capture is shut down is answered 'Shutdown called.'.
        if (fs === realFS)
          void Promise.resolve(FullStory('getSessionAsync')).catch(
            (error: unknown) => {
              const message = error instanceof Error ? error.message : '';
              if (message === 'Shutdown called.') return;
              const loading = message.startsWith('Error loading');
              if (loading && page.ownScript)
                page.failed = new StepError('FullStory script failed to load', {
                  code: 'vendor-not-loaded',
                });
              reportCause(
                collector,
                logger,
                {
                  step: stepId('destination', id),
                  code: loading ? 'vendor-not-loaded' : 'vendor-error',
                },
                loading
                  ? 'FullStory script failed to load: calls made before it may be lost'
                  : 'FullStory refused a call',
                { error },
              );
            },
          );
      },
      'vendor-not-ready',
      'FullStory init failed',
    );

    const route =
      Object.keys(config.consent ?? {}).length ||
      Object.keys(keysOf(config.settings?.consent, 'capture')).length;
    if (options.startCaptureManually && !route)
      logger.warn(
        'FullStory startCaptureManually: nothing calls start without config.consent or a "capture" key',
        { setting: 'startCaptureManually' },
      );
  },

  async push(event, context) {
    const { config, rule, env, collector, logger, id } = context;
    const fs = getFS(env);
    const page = pageOf(fs);
    if (page.failed) throw page.failed;

    const settings: Partial<Settings> = config.settings || {};
    const mappingSettings: Mapping = rule?.settings || {};

    // 1. Reset -- releases the browser from the identified user.
    if (mappingSettings.reset !== undefined) {
      const reset =
        typeof mappingSettings.reset === 'boolean'
          ? mappingSettings.reset
          : await getMappingValue(event, mappingSettings.reset, { collector });
      if (reset) {
        await send(() => fs.setIdentity({ anonymous: true }));
        page.identity = undefined;
      }
    }

    // 2. Identify -- rule-level override wins over destination-level, sent
    // once per person; a uid that stops resolving releases the one kept.
    const identifyMapping = mappingSettings.identify ?? settings.identify;
    if (identifyMapping !== undefined) {
      const resolved = await getMappingValue(event, identifyMapping, {
        collector,
      });
      const { uid, properties } = isObject(resolved) ? resolved : {};
      const identity = JSON.stringify({ uid, properties });
      if (empty(uid) && page.identity !== undefined) {
        await send(() => fs.setIdentity({ anonymous: true }));
        page.identity = undefined;
      } else if (empty(uid)) skipped(logger, event, 'setIdentity', 'identify');
      else if (identity === page.identity)
        logger.debug('FullStory skipped setIdentity: identify unchanged', {
          event: event.name,
        });
      else {
        if (!isString(uid))
          asMapped(
            collector,
            logger,
            id,
            event,
            'identify',
            'FullStory identify uid is no string',
          );
        if (properties !== undefined && !isObject(properties))
          asMapped(
            collector,
            logger,
            id,
            event,
            'identify',
            'FullStory identify properties is no object',
          );
        await send(() =>
          fs.setIdentity(
            properties === undefined ? { uid } : { uid, properties },
          ),
        );
        page.identity = identity;
      }
    }

    // 3. setProperties -- user or page scope
    if (mappingSettings.set !== undefined) {
      const resolved = await getMappingValue(event, mappingSettings.set, {
        collector,
      });
      if (empty(resolved)) skipped(logger, event, 'setProperties', 'set');
      else {
        if (!isObject(resolved))
          asMapped(
            collector,
            logger,
            id,
            event,
            'set',
            'FullStory set is no object',
          );
        const type = mappingSettings.setType || 'user';
        await send(() => fs.setProperties({ type, properties: resolved }));
      }
    }

    // 4. Default trackEvent -- unless rule.silent is set
    if (rule?.silent !== true) {
      const eventName = isString(rule?.name) ? rule.name : event.name;
      const { data: properties = {} } = mappedData(context, { object: true });
      await send(() => fs.trackEvent({ name: eventName, properties }));
    }

    // A silent rule whose settings resolve nothing sends nothing: a
    // declared skip, not a failure.
  },

  async on(type, { config, data, env, collector }) {
    if (type !== 'consent' || !isObject(data)) return;
    const calls = consentCalls(
      getFS(env),
      isObject(config.settings) ? config.settings.consent : undefined,
      config.consent,
      data,
      collector.consent,
    );

    for (const fn of calls)
      await stepCall(
        fn,
        'consent-not-applied',
        'FullStory did not take the consent update',
      );
  },
};

export default destinationFullStory;
