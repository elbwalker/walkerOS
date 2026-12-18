import type { Logger, WalkerOS } from '@walkeros/core';
import {
  getGrantedConsent,
  getMappingValue,
  isArray,
  isObject,
  isString,
  mappedData,
  reportCause,
  StepError,
  stepCall,
  stepId,
} from '@walkeros/core';
import { claimVendorAccount, getEnv, loadVendor } from '@walkeros/web-core';
import Clarity from '@microsoft/clarity';
import type {
  ClarityQueue,
  ClaritySDK,
  ConsentV2,
  Destination,
  Env,
  Mapping,
  Settings,
} from './types';

// Types export
export * as DestinationClarity from './types';

/** The Clarity tag script, as `@microsoft/clarity` addresses it. */
const SCRIPT_SRC = 'https://www.clarity.ms/tag/';

const CATEGORIES = ['analytics_Storage', 'ad_Storage'] as const;

/**
 * The `window.clarity` stub the tag script replays, the one
 * `@microsoft/clarity` installs before it adds the script.
 */
function installStub(): ClarityQueue {
  const { window } = getEnv();
  if (window.clarity) return window.clarity;
  const queue: unknown[] = [];
  const clarity: ClarityQueue = Object.assign(
    (...args: unknown[]) => {
      queue.push(args);
    },
    { q: queue },
  );
  window.clarity = clarity;
  return clarity;
}

/** The tag script `loadVendor` injects; it replays the stub's queue. */
function vendor(apiKey: string, env: Env | undefined, timeout?: number) {
  return loadVendor(
    `${SCRIPT_SRC}${apiKey}?ref=npm`,
    () => getEnv().window.clarity,
    { timeout, document: getEnv<Env>(env).document },
  );
}

/**
 * The real SDK: `@microsoft/clarity` for the calls, with its script added
 * through `loadVendor`, so a script that fails to load fails every later
 * call with `vendor-not-loaded`.
 */
function realClarity(
  apiKey: string,
  env: Env | undefined,
  timeout?: number,
): ClaritySDK {
  const loaded = () => vendor(apiKey, env, timeout).check();
  return {
    init: () => {
      installStub();
      vendor(apiKey, env, timeout);
    },
    // Values go to the queue as mapped, which the SDK's typing does not allow.
    identify: (...args) => {
      loaded();
      installStub()('identify', ...args);
    },
    setTag: (key, value) => {
      loaded();
      installStub()('set', key, value);
    },
    event: (name) => {
      loaded();
      Clarity.event(name);
    },
    // A partial update names only the categories of the consent change,
    // which the SDK's typing does not allow; it forwards the same way.
    consentV2: (options) => installStub()('consentv2', options),
    upgrade: (reason) => {
      loaded();
      Clarity.upgrade(reason);
    },
  };
}

function isClaritySDK(value: unknown): value is ClaritySDK {
  return (
    isObject(value) &&
    ['init', 'identify', 'setTag', 'event', 'consentV2', 'upgrade'].every(
      (key) => typeof value[key] === 'function',
    )
  );
}

/**
 * Resolve the Clarity SDK: the caller-provided mock when available (tests),
 * otherwise the real one.
 */
function getClarity(
  env: Env | undefined,
  apiKey: string,
  timeout?: number,
): ClaritySDK {
  const mock = env?.clarity;
  if (mock === undefined) return realClarity(apiKey, env, timeout);
  if (isClaritySDK(mock)) return mock;
  throw new StepError('env.clarity is not a Clarity SDK', { code: 'config' });
}

const send = (fn: () => unknown) =>
  stepCall(fn, 'transport', 'Clarity call failed');

const isScalar = (value: unknown) =>
  isString(value) || typeof value === 'number' || typeof value === 'boolean';

/**
 * The tags of an object: numbers and booleans as strings, lists of them as
 * strings, any other value as mapped. Values that resolved to nothing are
 * left out.
 */
function tagsOf(values: Record<string, unknown>): Array<[string, unknown]> {
  const tags: Array<[string, unknown]> = [];
  for (const [key, value] of Object.entries(values)) {
    if (value == null || value === '') continue;
    if (isScalar(value)) tags.push([key, String(value)]);
    else if (isArray(value) && value.every(isScalar))
      tags.push([key, value.map(String)]);
    else tags.push([key, value]);
  }
  return tags;
}

/** Why Clarity's script drops a tag, when it does. */
function tagProblem(key: string, value: unknown): string | undefined {
  const values = isString(value) ? [value] : value;
  if (!isArray(values) || !values.every(isString))
    return `Clarity tag ${key} is no string or list of strings`;
  if (key.length >= 255 || values.some((item) => item.length >= 255))
    return `Clarity tag ${key} has 255 characters or more`;
}

/**
 * Call `Clarity.identify(...)` with only the positional arguments actually
 * provided. Trailing undefined args are dropped so callers see a clean
 * signature (`identify('us3r')` instead of `identify('us3r', undefined, undefined, undefined)`).
 */
function callIdentify(
  clarity: ClaritySDK,
  customId: unknown,
  customSessionId?: unknown,
  customPageId?: unknown,
  friendlyName?: unknown,
): unknown {
  if (friendlyName !== undefined)
    return clarity.identify(
      customId,
      customSessionId,
      customPageId,
      friendlyName,
    );
  if (customPageId !== undefined)
    return clarity.identify(customId, customSessionId, customPageId);
  if (customSessionId !== undefined)
    return clarity.identify(customId, customSessionId);
  return clarity.identify(customId);
}

/**
 * Clarity's ConsentV2 update for one consent change, or none to send. With
 * `settings.consent` each category a key of the change is mapped to is
 * granted only when every key mapped to it is granted in the consent state.
 * Without it the destination's required consent decides, as it gates the
 * pushes: a grant grants analytics storage only, a revocation denies both.
 */
function consentOf(
  settings: unknown,
  required: WalkerOS.Consent | undefined,
  change: Record<string, unknown>,
  state: WalkerOS.Consent,
): ConsentV2 | undefined {
  const table = isObject(settings) ? settings.consent : undefined;
  if (isObject(table)) {
    const v2: ConsentV2 = {};
    for (const category of CATEGORIES) {
      const keys = Object.keys(table).filter((key) => table[key] === category);
      if (!keys.some((key) => key in change)) continue;
      v2[category] = keys.every((key) => state[key] === true)
        ? 'granted'
        : 'denied';
    }
    return Object.keys(v2).length ? v2 : undefined;
  }

  if (!required || !Object.keys(required).some((key) => key in change))
    return undefined;
  return getGrantedConsent(required, state) !== false
    ? { analytics_Storage: 'granted' }
    : { analytics_Storage: 'denied', ad_Storage: 'denied' };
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
  logger.debug(`Clarity skipped ${call}: ${key} resolved to nothing`, {
    event: event.name,
  });
}

export const destinationClarity: Destination = {
  type: 'clarity',

  config: {},

  async init({ config, env, logger }) {
    const apiKey = config.settings?.apiKey;
    if (!apiKey)
      throw new StepError('Clarity needs settings.apiKey', { code: 'config' });

    // The page runs one Clarity project; init hands the tag no other option
    const { document } = getEnv<Env>(env);
    claimVendorAccount('clarity', apiKey, document);

    // A Clarity no tag of this project started (the page's own tag, another
    // bundle's) keeps running: this project's tag then adds nothing.
    const tags = Array.from(document?.querySelectorAll('script[src]') ?? []);
    if (
      !env?.clarity &&
      getEnv().window.clarity &&
      !tags.some(
        (tag) => tag.getAttribute('src')?.split('?')[0] === SCRIPT_SRC + apiKey,
      )
    )
      logger.warn(
        `Clarity already runs on this page: project ${apiKey} adds no recording`,
      );

    await stepCall(
      () => getClarity(env, apiKey, config.timeout).init(apiKey),
      'vendor-not-ready',
      'Clarity init failed',
    );
  },

  async push(event, context) {
    const { config, rule, env, collector, logger, id } = context;
    const settings: Partial<Settings> = config.settings || {};
    const clarity = getClarity(env, settings.apiKey ?? '', config.timeout);
    const mappingSettings: Mapping = rule?.settings || {};
    // A value Clarity cannot take is sent as mapped, with one WARN naming it.
    const warn = (message: string, mappingKey: string) =>
      reportCause(
        collector,
        logger,
        { step: stepId('destination', id), code: 'mapping' },
        message,
        { event: event.name, mappingKey },
        'warn',
      );
    const setTags = async (values: Record<string, unknown>) => {
      const tags = tagsOf(values);
      for (const [key, value] of tags) {
        const problem = tagProblem(key, value);
        if (problem) warn(problem, key);
        await send(() => clarity.setTag(key, value));
      }
      return tags.length;
    };

    // 1. Identify - rule-level override wins over destination-level.
    //    Fires first per Clarity's own guidance so subsequent tag/event
    //    calls are associated with the right user.
    const identifyMapping = mappingSettings.identify ?? settings.identify;
    if (identifyMapping !== undefined) {
      const resolved = await getMappingValue(event, identifyMapping, {
        collector,
      });
      const args = isObject(resolved) ? resolved : {};
      const { customId, customSessionId, customPageId, friendlyName } = args;
      if (customId != null && customId !== '') {
        for (const key of [
          'customId',
          'customSessionId',
          'customPageId',
          'friendlyName',
        ])
          if (args[key] !== undefined && !isString(args[key]))
            warn(`Clarity identify ${key} is no string`, key);
        await send(() =>
          callIdentify(
            clarity,
            customId,
            customSessionId,
            customPageId,
            friendlyName,
          ),
        );
      } else skipped(logger, event, 'identify', 'identify');
    }

    // 2. Include tags - pre-flattened by core into context.data
    const { data } = mappedData(context, { object: true });
    if (data) await setTags(data);

    // 3. Explicit tags via mapping.settings.set
    if (mappingSettings.set !== undefined) {
      const resolved = await getMappingValue(event, mappingSettings.set, {
        collector,
      });
      if (isObject(resolved)) {
        if (!(await setTags(resolved))) skipped(logger, event, 'setTag', 'set');
      } else if (resolved == null) skipped(logger, event, 'setTag', 'set');
      else
        reportCause(
          collector,
          logger,
          { step: stepId('destination', id), code: 'not-sent' },
          'Clarity settings.set is not an object and sets no tag',
          { event: event.name, mappingKey: 'set' },
          'error',
        );
    }

    // 4. Session priority upgrade
    if (mappingSettings.upgrade !== undefined) {
      const reason = await getMappingValue(event, mappingSettings.upgrade, {
        collector,
      });
      if (isString(reason) && reason) await send(() => clarity.upgrade(reason));
      else skipped(logger, event, 'upgrade', 'upgrade');
    }

    // 5. Default event forwarding - unless rule.silent is set
    if (rule?.silent !== true) {
      const eventName = isString(rule?.name) ? rule.name : event.name;
      await send(() => clarity.event(eventName));
    }

    // A silent rule whose settings resolve nothing sends nothing: a
    // declared skip, not a failure.
  },

  async on(type, { config, data, env, collector, logger, id }) {
    if (type !== 'consent' || !isObject(data)) return;
    const required = config.consent;
    const v2 = consentOf(config.settings, required, data, collector.consent);

    const apiKey = isObject(config.settings) ? config.settings.apiKey : '';
    if (v2)
      await stepCall(
        () =>
          getClarity(
            env,
            isString(apiKey) ? apiKey : '',
            config.timeout,
          ).consentV2(v2),
        'consent-not-applied',
        'Clarity did not take the consent update',
      );

    // Clarity documents no call that stops its recording.
    if (
      required &&
      Object.keys(required).some((key) => key in data) &&
      getGrantedConsent(required, collector.consent) === false
    )
      reportCause(
        collector,
        logger,
        { step: stepId('destination', id), code: 'consent-not-applied' },
        'Clarity keeps recording without cookies until the page unloads',
        {},
        'warn',
      );
  },
};

export default destinationClarity;
