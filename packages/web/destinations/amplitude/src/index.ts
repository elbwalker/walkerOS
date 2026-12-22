import type { Collector, Logger, WalkerOS } from '@walkeros/core';
import {
  getGrantedConsent,
  getMappingValue,
  isArray,
  isDefined,
  isNumber,
  isObject,
  mappedData,
  type MappedDataContext,
  isString,
  reportCause,
  StepError,
  stepCall,
  stepId,
} from '@walkeros/core';
import { claimVendorAccount, getEnv } from '@walkeros/web-core';
import * as amplitudeSDK from '@amplitude/unified';
import type {
  AmplitudePlugin,
  AmplitudeSDK,
  Destination,
  Env,
  IdentifyInstance,
  Mapping,
  RevenueInstance,
  RuntimeState,
  Settings,
} from './types';

// Types export
export * as DestinationAmplitude from './types';

type RealSDK = AmplitudeSDK<amplitudeSDK.Identify, amplitudeSDK.Revenue>;

/**
 * A new @amplitude/unified client. Each destination starts its own, with its
 * own project, identity, queue and plugins. Its `init` sets up analytics,
 * `add` one plugin at a time.
 */
function createClient(): RealSDK {
  const client = amplitudeSDK.createInstance();
  return {
    // The unified client forwards three arguments, and with three the
    // analytics SDK reads the second as a user id: the options go third.
    init: (apiKey, options) => client.init(apiKey, undefined, options),
    add: (plugin) => client.add(plugin),
    track: (eventType, eventProperties) =>
      client.track(eventType, eventProperties),
    identify: (identify) => client.identify(identify),
    revenue: (revenue) => client.revenue(revenue),
    reset: () => client.reset(),
    setOptOut: (optOut) => client.setOptOut(optOut),
    setUserId: (userId) => client.setUserId(userId),
    setDeviceId: (deviceId) => client.setDeviceId(deviceId),
    setSessionId: (sessionId) => client.setSessionId(sessionId),
    setGroup: (groupType, groupName) => client.setGroup(groupType, groupName),
    groupIdentify: (groupType, groupName, identify) =>
      client.groupIdentify(groupType, groupName, identify),
    Identify: amplitudeSDK.Identify,
    Revenue: amplitudeSDK.Revenue,
  };
}

/** The client this destination's init started. */
function clientOf(settings: unknown): AmplitudeSDK {
  const state = isObject(settings) ? settings._state : undefined;
  const client = isObject(state) ? state.client : undefined;
  if (isAmplitudeSDK(client)) return client;
  throw new StepError('Amplitude not ready: init started no client', {
    code: 'not-ready',
  });
}

/** The caller-provided mock (tests), if the env carries one. */
function mockOf(env: unknown): AmplitudeSDK | undefined {
  const amplitude = isObject(env) ? env.amplitude : undefined;
  if (amplitude === undefined || isAmplitudeSDK(amplitude)) return amplitude;
  throw new StepError('env.amplitude is not an Amplitude SDK', {
    code: 'config',
  });
}

function isAmplitudeSDK(value: unknown): value is AmplitudeSDK {
  return (
    isObject(value) &&
    [
      'init',
      'add',
      'track',
      'identify',
      'revenue',
      'reset',
      'setOptOut',
      'setUserId',
      'setDeviceId',
      'setSessionId',
      'setGroup',
      'groupIdentify',
      'Identify',
      'Revenue',
    ].every((key) => typeof value[key] === 'function')
  );
}

/**
 * Hands a call to the SDK. Its AmplitudeReturn carries the upload's result
 * later: `report` gets it without holding the push.
 */
async function send(
  fn: () => unknown,
  report?: (result: unknown) => void,
): Promise<void> {
  const returned = await stepCall(fn, 'transport', 'Amplitude call failed');
  if (report && isObject(returned) && returned.promise instanceof Promise)
    returned.promise.then(report, (error: unknown) =>
      report({ code: 0, message: error }),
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
  logger.debug(`Amplitude skipped ${call}: ${key} resolved to nothing`, {
    event: event.name,
  });
}

/** Waits for a call and the `promise` its AmplitudeReturn carries. */
async function settled(fn: () => unknown): Promise<void> {
  const result = await fn();
  if (isObject(result) && result.promise instanceof Promise)
    await result.promise;
}

/**
 * Deterministic string → positive integer hash (djb2).
 * Same input always produces the same output, so Amplitude's
 * setSessionId receives a stable number for cross-page-load session
 * continuity even when walkerOS sessions are string IDs.
 */
function hashStringToInt(value: string): number {
  let hash = 5381;
  for (let i = 0; i < value.length; i++) {
    hash = ((hash << 5) + hash + value.charCodeAt(i)) | 0;
  }
  return Math.abs(hash);
}

/** An id as text: walkerOS's tagging casts `id:12345` to a number. */
function idText(value: unknown): string | undefined {
  if (Number.isFinite(value)) return String(value);
  return isString(value) && value !== '' ? value : undefined;
}

/**
 * Compare resolved identity against runtime state, call only the setters
 * that actually changed. Returns the updated state snapshot.
 */
async function applyIdentitySetters<
  I extends IdentifyInstance,
  R extends RevenueInstance,
>(
  amp: AmplitudeSDK<I, R>,
  send: (fn: () => unknown) => Promise<unknown>,
  resolved: Record<string, unknown>,
  lastIdentity: RuntimeState['lastIdentity'] = {},
): Promise<NonNullable<RuntimeState['lastIdentity']>> {
  const updated = { ...lastIdentity };

  if ('user' in resolved) {
    const user = idText(resolved.user);
    if (resolved.user === null || resolved.user === '') {
      await send(() => amp.setUserId(undefined));
      delete updated.user;
    } else if (user && user !== lastIdentity.user) {
      await send(() => amp.setUserId(user));
      updated.user = user;
    }
  }

  if ('device' in resolved) {
    const device = idText(resolved.device);
    if (device && device !== lastIdentity.device) {
      await send(() => amp.setDeviceId(device));
      updated.device = device;
    }
  }

  if ('session' in resolved) {
    const session = resolved.session;
    // Amplitude requires number (Unix ms or other integer). walkerOS
    // sessions are often strings (e.g. 's3ss10n'). Numeric strings parse
    // directly; non-numeric strings are hashed deterministically via
    // djb2 → same string always produces the same session number,
    // preserving cross-page-load consistency.
    const asNumber = isNumber(session)
      ? session
      : isString(session) && /^\d+$/.test(session)
        ? Number(session)
        : isString(session)
          ? hashStringToInt(session)
          : undefined;
    if (asNumber !== undefined && asNumber !== lastIdentity.session) {
      await send(() => amp.setSessionId(asNumber));
      updated.session = asNumber;
    }
  }

  return updated;
}

type IdentifyOpKey =
  | 'set'
  | 'setOnce'
  | 'add'
  | 'append'
  | 'prepend'
  | 'preInsert'
  | 'postInsert'
  | 'remove';

const IDENTIFY_OP_KEYS: IdentifyOpKey[] = [
  'set',
  'setOnce',
  'add',
  'append',
  'prepend',
  'preInsert',
  'postInsert',
  'remove',
];

/**
 * Build a chained Identify instance from a resolved object's operation
 * keys. Returns undefined if no operations are present (so the caller
 * can skip amplitude.identify() entirely).
 */
function buildIdentify<I extends IdentifyInstance, R extends RevenueInstance>(
  amp: AmplitudeSDK<I, R>,
  resolved: Record<string, unknown>,
): I | undefined {
  let identify: I | undefined;
  const ensure = (): I => {
    if (!identify) identify = new amp.Identify();
    return identify;
  };

  for (const op of IDENTIFY_OP_KEYS) {
    const bag = resolved[op];
    if (!isObject(bag)) continue;
    for (const [prop, value] of Object.entries(bag)) {
      if (!isDefined(value)) continue;
      if (op === 'add') {
        if (isNumber(value)) ensure().add(prop, value);
      } else {
        ensure()[op](prop, value);
      }
    }
  }

  if (isArray(resolved.unset)) {
    for (const prop of resolved.unset) {
      if (isString(prop)) ensure().unset(prop);
    }
  }

  if (resolved.clearAll === true) {
    ensure().clearAll();
  }

  return identify;
}

/** A Revenue instance from one resolved item, each field by its type. */
function buildRevenue<I extends IdentifyInstance, R extends RevenueInstance>(
  amp: AmplitudeSDK<I, R>,
  item: Record<string, unknown>,
): R {
  const rev = new amp.Revenue();
  const { productId, price, quantity, revenueType, currency, revenue } = item;
  const { receipt, receiptSig, eventProperties } = item;
  if (isString(productId)) rev.setProductId(productId);
  if (isNumber(price)) rev.setPrice(price);
  if (isNumber(quantity)) rev.setQuantity(quantity);
  if (isString(revenueType)) rev.setRevenueType(revenueType);
  if (isString(currency)) rev.setCurrency(currency);
  if (isNumber(revenue)) rev.setRevenue(revenue);
  if (isString(receipt)) rev.setReceipt(receipt);
  if (isString(receiptSig)) rev.setReceiptSig(receiptSig);
  if (isObject(eventProperties)) rev.setEventProperties(eventProperties);
  return rev;
}

/** Starts analytics, then each plugin the settings enable, in that order. */
async function start<I extends IdentifyInstance, R extends RevenueInstance>(
  amp: AmplitudeSDK<I, R>,
  settings: Settings,
): Promise<void> {
  const {
    apiKey,
    identify: _identify,
    sessionReplay,
    experiment,
    engagement,
    _state: _existingState,
    ...browserOptions
  } = settings;

  const analyticsOptions = {
    autocapture: false,
    identityStorage: 'none' as const,
    ...browserOptions,
  };

  await stepCall(
    () => settled(() => amp.init(apiKey, analyticsOptions)),
    'vendor-not-ready',
    'Amplitude init failed',
  );

  // Session Replay, Experiment and Guides & Surveys are opt-in, each on its
  // own: only the ones the settings enable start, on the analytics server
  // zone and instance. Each package loads only then, with a dynamic import:
  // a static one of @amplitude/engagement-browser (an ESM entry without
  // "type": "module") can come in as CommonJS without its named exports
  // under Node loaders such as tsx, and failed every import of this module.
  const { serverZone, instanceName } = analyticsOptions;
  const shared = {
    ...(serverZone ? { serverZone } : {}),
    ...(instanceName ? { instanceName } : {}),
  };
  const plugins: Array<[string, () => Promise<AmplitudePlugin>]> = [];
  if (sessionReplay)
    plugins.push([
      'Session Replay',
      async () => {
        const { sessionReplayPlugin } =
          await import('@amplitude/plugin-session-replay-browser');
        return sessionReplayPlugin({ ...sessionReplay, ...shared });
      },
    ]);
  if (experiment?.deploymentKey)
    plugins.push([
      'Experiment',
      async () => {
        const { experimentPlugin } =
          await import('@amplitude/plugin-experiment-browser');
        return experimentPlugin({ ...experiment, ...shared });
      },
    ]);
  if (engagement)
    plugins.push([
      'Guides & Surveys',
      async () => {
        const { plugin } = await import('@amplitude/engagement-browser');
        return plugin({
          ...(engagement === true ? {} : engagement),
          ...shared,
        });
      },
    ]);

  for (const [name, create] of plugins)
    await stepCall(
      async () => {
        const plugin = await create();
        await settled(() => amp.add(plugin));
      },
      'vendor-not-ready',
      `Amplitude ${name} failed to start`,
    );
}

async function pushTo<I extends IdentifyInstance, R extends RevenueInstance>(
  amp: AmplitudeSDK<I, R>,
  event: WalkerOS.Event,
  settings: Settings,
  mappingSettings: Mapping,
  rule: { name?: unknown; silent?: boolean } | undefined,
  context: MappedDataContext,
  collector: Collector.Instance,
  logger: Logger.Instance,
): Promise<void> {
  const state: RuntimeState = settings._state || {};

  // The SDK answers after the upload: a code outside 2xx is a refusal, one
  // ERROR line while the push, a hand-off, stays done.
  const refused = (result: unknown) => {
    if (!isObject(result) || !isNumber(result.code)) return;
    const { code, message } = result;
    if (code >= 200 && code < 300) return;
    reportCause(
      collector,
      logger,
      {
        step: stepId('destination', context.id),
        code: 'vendor-error',
        ...(code ? { status: code } : {}),
      },
      'Amplitude did not take the event',
      { event: event.name, ...(message ? { error: message } : {}) },
    );
  };

  // Amplitude gives an event without a user to the last one seen on its
  // device id, so a release takes a new device id too: reset(), not
  // setUserId(undefined).
  const release = async () => {
    await send(() => amp.reset());
    state.lastIdentity = {};
    state.identified = false;
  };

  // 1. Reset - fires first so subsequent identity calls start clean.
  if (mappingSettings.reset !== undefined) {
    const resolved =
      typeof mappingSettings.reset === 'boolean'
        ? mappingSettings.reset
        : await getMappingValue(event, mappingSettings.reset, {
            collector,
          });
    if (resolved) await release();
  }

  // 2. Identity setters - rule-level override wins over destination-level. The
  //    user settings.identify set is released once it resolves none (a
  //    withdrawn consent, a logout); a rule's identify says nothing about
  //    other events. A device and session mapped beside it are set again.
  const identifyMapping = mappingSettings.identify ?? settings.identify;
  let identifyResolved: Record<string, unknown> | undefined;
  if (identifyMapping !== undefined) {
    const resolved = await getMappingValue(event, identifyMapping, {
      collector,
    });
    const everyEvent = identifyMapping === settings.identify;
    const identified =
      isObject(resolved) && idText(resolved.user) !== undefined;
    const released = everyEvent && !identified && state.identified;
    if (released) await release();
    if (isObject(resolved)) {
      identifyResolved = resolved;
      state.lastIdentity = await applyIdentitySetters(
        amp,
        send,
        resolved,
        state.lastIdentity,
      );
    } else if (!released) skipped(logger, event, 'identify', 'identify');
    if (everyEvent && identified) state.identified = true;
  }

  // 3. Identify operations - fires amplitude.identify() if the resolved
  //    object has any op keys (set, setOnce, add, ...).
  if (identifyResolved) {
    const id = buildIdentify(amp, identifyResolved);
    if (id) await send(() => amp.identify(id), refused);
  }

  // 4. Group assignment
  if (mappingSettings.group !== undefined) {
    const resolved = await getMappingValue(event, mappingSettings.group, {
      collector,
    });
    const { type, name } = isObject(resolved) ? resolved : {};
    if (isString(type) && (isString(name) || isStringArray(name)))
      await send(() => amp.setGroup(type, name), refused);
    else skipped(logger, event, 'setGroup', 'group');
  }

  // 5. Group identify (properties on the group)
  if (mappingSettings.groupIdentify !== undefined) {
    const resolved = await getMappingValue(
      event,
      mappingSettings.groupIdentify,
      { collector },
    );
    const { type, name } = isObject(resolved) ? resolved : {};
    const id =
      isObject(resolved) && isString(type) && isString(name)
        ? buildIdentify(amp, resolved)
        : undefined;
    if (id && isString(type) && isString(name))
      await send(() => amp.groupIdentify(type, name, id), refused);
    else skipped(logger, event, 'groupIdentify', 'groupIdentify');
  }

  // 6. Revenue - single object or array from loop → N revenue() calls.
  if (mappingSettings.revenue !== undefined) {
    const resolved = await getMappingValue(event, mappingSettings.revenue, {
      collector,
    });
    let sent = 0;
    for (const item of isArray(resolved) ? resolved : [resolved]) {
      if (!isObject(item)) continue;
      const revenue = buildRevenue(amp, item);
      await send(() => amp.revenue(revenue), refused);
      sent++;
    }
    if (!sent) skipped(logger, event, 'revenue', 'revenue');
  }

  // 7. Default track
  if (rule?.silent !== true) {
    const eventType = isString(rule?.name) ? rule.name : event.name;
    const eventProperties = mappedData(context, { object: true }).data ?? {};
    await send(() => amp.track(eventType, eventProperties), refused);
  }

  // Persist state mutations back onto config.settings. A silent rule whose
  // settings resolve nothing (or an identity that is already current) sends
  // nothing: a declared skip, not a failure.
  settings._state = state;
}

function isStringArray(value: unknown): value is string[] {
  return isArray(value) && value.every(isString);
}

export const destinationAmplitude: Destination = {
  type: 'amplitude',

  config: {},

  // The SDK starts in init, so it collects from page load on.
  async init({ config, env }) {
    const apiKey = config.settings?.apiKey;
    if (!apiKey)
      throw new StepError('Amplitude needs settings.apiKey', {
        code: 'config',
      });
    const settings: Settings = { ...config.settings, apiKey };
    const mock = mockOf(env);

    // Clients on one instance name share its connector, so it serves one project
    claimVendorAccount(
      'amplitude:' + (settings.instanceName ?? '$default_instance'),
      apiKey,
      getEnv<Env>(env).document,
    );

    // Every Session Replay plugin on a page drives one recorder, for one project
    if (settings.sessionReplay)
      claimVendorAccount(
        'amplitude-session-replay',
        apiKey,
        getEnv<Env>(env).document,
        settings.sessionReplay,
      );

    const _state: RuntimeState = { lastIdentity: {} };
    if (mock) await start(mock, settings);
    else {
      // The SDK answers a second init after a failed one as done without
      // starting: every attempt gets a fresh client.
      const client = createClient();
      await start(client, settings);
      _state.client = client;
    }

    return { ...config, settings: { ...settings, _state } };
  },

  async push(event, context) {
    const { config, rule, env, collector, logger } = context;
    const settings: Settings = { apiKey: '', ...config.settings };
    const mappingSettings: Mapping = rule?.settings || {};
    await pushTo(
      mockOf(env) ?? clientOf(settings),
      event,
      settings,
      mappingSettings,
      rule,
      context,
      collector,
      logger,
    );
  },

  // The destination's required consent decides, as it gates the pushes: a
  // revocation opts out of Amplitude, a grant opts back in.
  async on(type, { config, data, env, collector }) {
    const required = config.consent;
    if (type !== 'consent' || !required || !isObject(data)) return;
    if (!Object.keys(required).some((key) => key in data)) return;

    const granted = getGrantedConsent(required, collector.consent) !== false;
    const amp = mockOf(env) ?? clientOf(config.settings);
    await stepCall(
      () => amp.setOptOut(!granted),
      'consent-not-applied',
      'Amplitude did not take the consent update',
    );
  },
};

export default destinationAmplitude;
