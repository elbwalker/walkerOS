import type { Logger, WalkerOS } from '@walkeros/core';
import {
  getMappingValue,
  isObject,
  isString,
  mappedData,
  reportCause,
  StepError,
  stepId,
} from '@walkeros/core';
import {
  claimVendorAccount,
  getEnv,
  loadVendor,
  VENDOR_SCRIPT_MARKER,
} from '@walkeros/web-core';
import type { HotjarSDK, Destination, Env, Mapping, Settings } from './types';

// Types export
export * as DestinationHotjar from './types';

/** Hotjar's script for a site and snippet version. */
const scriptSrc = (siteId: number, version: number) =>
  `https://static.hotjar.com/c/hotjar-${siteId}.js?sv=${version}`;

/** Event names as Hotjar documents them. */
const EVENT_NAME = /^[A-Za-z0-9 _\-.:/]{1,250}$/;

/** Whether a walkerOS bundle injected `src`, this one or another. */
function injected(doc: Document | undefined, src: string): boolean {
  return Array.from(
    doc?.querySelectorAll(`script[${VENDOR_SCRIPT_MARKER}]`) ?? [],
  ).some((script) => script.getAttribute('src') === src);
}

/**
 * Hotjar's tracking code: the `window.hj` queue and the `_hjSettings` its
 * script reads, with the script added through `loadVendor`, so a script that
 * fails to load fails every later call with `vendor-not-loaded`. Beside the
 * page's own Hotjar (its settings, no script of walkerOS) calls go to its
 * queue and nothing is added.
 */
function realHotjar(
  settings: Partial<Settings>,
  env: Env | undefined,
  timeout?: number,
): HotjarSDK {
  const hjid = settings.siteId ?? 0;
  const hjsv = settings.hotjarVersion ?? 6;
  const src = scriptSrc(hjid, hjsv);
  const { document } = getEnv<Env>(env);
  const vendor = (load: boolean) =>
    loadVendor(load ? src : undefined, () => getEnv().window.hj, {
      timeout,
      document,
      attributes: settings.nonce ? { nonce: settings.nonce } : undefined,
    });
  const command = (...args: unknown[]) => {
    vendor(injected(document, src)).check();
    const { hj } = getEnv().window;
    if (!hj)
      throw new StepError('Hotjar is not on the page', {
        code: 'vendor-not-ready',
      });
    hj(...args);
    return true;
  };

  return {
    init: () => {
      const { window } = getEnv();
      if (window._hjSettings && !injected(document, src)) return true;
      if (!window.hj) {
        const queue: unknown[] = [];
        window.hj = Object.assign(
          (...args: unknown[]) => {
            queue.push(args);
          },
          { q: queue },
        );
      }
      if (!window._hjSettings)
        window._hjSettings = { hjid, hjsv, hjdebug: settings.debug ?? false };
      vendor(true);
      return true;
    },
    event: (name) => command('event', name),
    identify: (userId, attributes) => command('identify', userId, attributes),
    stateChange: (path) => command('stateChange', path),
    isReady: () => Boolean(getEnv().window.hj),
  };
}

/**
 * Resolve the Hotjar SDK: the caller-provided mock when available (tests),
 * otherwise Hotjar's tracking code on the page.
 */
function getHotjar(
  env: Env | undefined,
  settings: Partial<Settings>,
  timeout?: number,
): HotjarSDK {
  return env?.hotjar ?? realHotjar(settings, env, timeout);
}

/**
 * Runs one Hotjar call. A call that throws or answers `false` (Hotjar
 * refused it) fails with `vendor-not-ready`; a push call is not retried.
 */
async function call(fn: () => unknown, message: string, retryable?: boolean) {
  let answer: unknown;
  try {
    answer = await fn();
  } catch (error) {
    if (error instanceof StepError) throw error;
    throw new StepError(message, {
      code: 'vendor-not-ready',
      retryable,
      cause: error,
    });
  }
  if (answer === false)
    throw new StepError(message, { code: 'vendor-not-ready', retryable });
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
  logger.debug(`Hotjar skipped ${call}: ${key} resolved to nothing`, {
    event: event.name,
  });
}

export const destinationHotjar: Destination = {
  type: 'hotjar',

  config: {},

  async init({ config, env, logger }) {
    const settings = config.settings;
    if (!settings?.siteId)
      throw new StepError('Hotjar needs settings.siteId', { code: 'config' });

    const hotjarVersion = settings.hotjarVersion ?? 6;
    const opts: { debug?: boolean; nonce?: string } = {};
    if (settings.debug !== undefined) opts.debug = settings.debug;
    if (settings.nonce !== undefined) opts.nonce = settings.nonce;

    const { siteId } = settings;
    // The page runs one Hotjar site, which reads its version and options once
    claimVendorAccount('hotjar', String(siteId), getEnv<Env>(env).document, {
      hotjarVersion,
      ...opts,
    });
    // Another site's Hotjar runs: the page's own or another bundle's.
    const page = env?.hotjar ? undefined : getEnv().window._hjSettings;
    if (page && page.hjid !== siteId)
      logger.warn(
        `Hotjar site ${page.hjid} already runs on this page: site ${siteId} is not loaded`,
      );
    await call(
      () =>
        getHotjar(env, settings, config.timeout).init(
          siteId,
          hotjarVersion,
          Object.keys(opts).length > 0 ? opts : undefined,
        ),
      'Hotjar init failed',
    );

    return config;
  },

  async push(event, context) {
    const { config, rule, env, collector, logger, id } = context;
    const settings = (config.settings || {}) as Partial<Settings>;
    const hotjar = getHotjar(env, settings, config.timeout);
    const mappingSettings = (rule?.settings || {}) as Mapping;
    // A value Hotjar cannot take is sent as mapped, with one WARN naming it.
    const warn = (message: string, mappingKey: string, code = 'mapping') =>
      reportCause(
        collector,
        logger,
        { step: stepId('destination', id), code },
        message,
        { event: event.name, mappingKey },
        'warn',
      );

    // 1. Identify -- rule-level override wins over destination-level.
    //    Fires first per Hotjar's guidance so subsequent event calls
    //    are associated with the right user.
    const identifyMapping = mappingSettings.identify ?? settings.identify;
    if (identifyMapping !== undefined) {
      const resolved = await getMappingValue(event, identifyMapping, {
        collector,
      });
      const { userId, ...attributes } = isObject(resolved) ? resolved : {};
      // Without a user id the attributes attach to the visitor's Hotjar ID.
      const user = userId == null || userId === '' ? null : userId;
      if (user !== null || Object.keys(attributes).length) {
        if (user !== null && !isString(user))
          warn('Hotjar identify userId is no string', 'userId');
        for (const [key, value] of Object.entries(attributes))
          if (
            !isString(value) &&
            typeof value !== 'number' &&
            typeof value !== 'boolean'
          )
            warn(
              `Hotjar identify attribute ${key} is no string, number or boolean`,
              key,
            );
        await call(
          () => hotjar.identify(user, attributes),
          'Hotjar identify failed',
          false,
        );
      } else skipped(logger, event, 'identify', 'identify');
    }

    // 2. SPA state change -- stateChange mapping resolves to path string.
    if (mappingSettings.stateChange !== undefined) {
      const resolved = await getMappingValue(
        event,
        mappingSettings.stateChange,
        { collector },
      );
      if (isString(resolved) && resolved) {
        await call(
          () => hotjar.stateChange(resolved),
          'Hotjar stateChange failed',
          false,
        );
      } else skipped(logger, event, 'stateChange', 'stateChange');
    }

    // 3. Default event forwarding -- unless rule.silent is set
    if (rule?.silent !== true) {
      const eventName = isString(rule?.name) ? rule.name : event.name;
      if (!EVENT_NAME.test(eventName))
        warn('Hotjar event name outside its documented characters', 'name');
      if (mappedData(context).set)
        warn(
          'Hotjar events take a name only: the mapped data is not sent',
          'data',
          'not-sent',
        );
      await call(() => hotjar.event(eventName), 'Hotjar event failed', false);
    }

    // A silent rule whose identify or stateChange resolves nothing sends
    // nothing: a declared skip, not a failure.
  },
};

export default destinationHotjar;
