import type {
  Destination as CoreDestination,
  Logger,
  WalkerOS,
} from '@walkeros/core';
import {
  getMappingValue,
  isArray,
  isFunction,
  isObject,
  mappedData,
  isString,
  isThenable,
  reportCause,
  StepError,
  stepCall,
  stepId,
} from '@walkeros/core';
import { AnalyticsBrowser } from '@segment/analytics-next';
import type { InitOptions } from '@segment/analytics-next';
import type {
  Destination,
  Env,
  RuntimeState,
  SegmentAnalytics,
  SegmentEventOptions,
  SegmentSDK,
  Settings,
} from './types';

// Types export
export * as DestinationSegment from './types';

/**
 * Real-SDK adapter - wraps AnalyticsBrowser's static load() in our
 * SegmentSDK shape so `env?.analytics ?? realSegment` works.
 *
 * Task 1 confirmed AnalyticsBrowser.load(settings, options) returns an
 * AnalyticsBrowser instance that exposes track/identify/group/page/...
 * The returned instance buffers method calls pre-load and replays them
 * once the internal load promise resolves.
 */
const realSegment: SegmentSDK = {
  load: (settings, options) =>
    AnalyticsBrowser.load(settings, options) as unknown as SegmentAnalytics,
};

function getSegment(env: Env | undefined): SegmentSDK {
  return env?.analytics ?? realSegment;
}

/**
 * Call sdk.load() with destructured Segment settings. The write key and the
 * CDN host go into the first argument, the settings Analytics.js reads
 * there; the rest are its init options.
 */
function loadAnalytics(sdk: SegmentSDK, settings: Settings): SegmentAnalytics {
  const {
    apiKey,
    cdnURL,
    integrations,
    useQueryString = false,
    identify: _identify,
    group: _group,
    consent: _consent,
    _state: _existingState,
    ...initOptions
  } = settings;

  // Apply walkerOS defaults that differ from Segment defaults. The query
  // string API would identify a visitor from a link (ajs_uid).
  const options: InitOptions = {
    initialPageview: false,
    ...initOptions,
    useQueryString,
  };

  // Segment's `All: false` means the downstream destinations, but
  // Analytics.js drops the delivery to Segment itself with them.
  if (integrations)
    options.integrations =
      integrations.All === false && integrations['Segment.io'] === undefined
        ? { ...integrations, 'Segment.io': true }
        : integrations;

  return sdk.load(
    { writeKey: apiKey, ...(cdnURL !== undefined ? { cdnURL } : {}) },
    options,
  );
}

function isSegmentAnalytics(value: unknown): value is SegmentAnalytics {
  return (
    isObject(value) &&
    ['track', 'identify', 'group', 'page', 'reset', 'setAnonymousId'].every(
      (key) => typeof value[key] === 'function',
    )
  );
}

type Send = (fn: () => unknown) => Promise<void>;

/**
 * Runs the Analytics.js calls of one event. A call settles with a context
 * that names a failed delivery: one ERROR line while the push, a hand-off,
 * stays done. An event in the SDK's retry buffer has not failed.
 */
function createSend(
  {
    collector,
    logger,
    id,
  }: Pick<CoreDestination.Context, 'collector' | 'logger' | 'id'>,
  event: WalkerOS.Event,
): Send {
  return async (fn) => {
    const sent = await stepCall(fn, 'transport', 'Segment call failed');
    if (!isObject(sent) || !isFunction(sent.failedDelivery)) return;
    const failure: unknown = sent.failedDelivery();
    if (!isObject(failure)) return;

    // An error, or the SDK's cancelation with a reason of its own
    const { reason } = failure;
    reportCause(
      collector,
      logger,
      { step: stepId('destination', id), code: 'vendor-error' },
      'Segment did not deliver the event',
      {
        event: event.name,
        error: isObject(reason) && reason.reason ? reason.reason : reason,
      },
    );
  };
}

/**
 * Stable hash of a traits object for state-diffing. Uses a deterministic
 * JSON stringify - key order matters but is consistent within a session
 * because object literal keys come in insertion order.
 */
function hashTraits(traits: Record<string, unknown> | undefined): string {
  if (!traits) return '';
  try {
    return JSON.stringify(traits);
  } catch {
    return '';
  }
}

/**
 * The Segment options of every call: the event's own time, and with
 * `settings.consent` configured the event's consent as context.
 *
 * `settings.consent` maps walkerOS consent keys → Segment category names.
 * Only walker keys present in the mapping are forwarded.
 */
function buildEventOptions(
  event: WalkerOS.Event,
  settings: Partial<Settings>,
): SegmentEventOptions {
  const options: SegmentEventOptions = {
    timestamp: new Date(event.timestamp).toISOString(),
  };

  const map = settings.consent;
  const consentState = event.consent;
  if (!map || !isObject(consentState)) return options;

  const categoryPreferences: Record<string, boolean> = {};
  for (const [walkerKey, segmentKey] of Object.entries(map)) {
    if (walkerKey in consentState) {
      categoryPreferences[segmentKey] = consentState[walkerKey] === true;
    }
  }

  if (Object.keys(categoryPreferences).length === 0) return options;

  return { ...options, context: { consent: { categoryPreferences } } };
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
  logger.debug(`Segment skipped ${call}: ${key} resolved to nothing`, {
    event: event.name,
  });
}

/** An id as text: walkerOS's tagging casts `id:12345` to a number. */
function idText(value: unknown): string | undefined {
  if (Number.isFinite(value)) return String(value);
  return isString(value) && value !== '' ? value : undefined;
}

/** Releases the identified person: Segment starts a new anonymous visitor. */
async function release(
  analytics: SegmentAnalytics,
  state: RuntimeState,
  send: Send,
): Promise<void> {
  await send(() => analytics.reset());
  state.lastIdentity = {};
  state.lastGroup = {};
  state.identified = false;
}

/**
 * Resolve and apply identity mapping. Calls analytics.identify() only
 * when the resolved value differs from the last-fired identity. False when
 * no userId, anonymousId or traits resolved.
 */
async function applyIdentify(
  analytics: SegmentAnalytics,
  resolved: Record<string, unknown>,
  state: RuntimeState,
  options: SegmentEventOptions,
  send: Send,
): Promise<boolean> {
  const last = state.lastIdentity || {};
  const userId = idText(resolved.userId);
  const anonymousId = idText(resolved.anonymousId);
  const traits =
    isObject(resolved.traits) && !isArray(resolved.traits)
      ? resolved.traits
      : undefined;

  if (anonymousId && anonymousId !== last.anonymousId)
    await send(() => analytics.setAnonymousId(anonymousId));

  if (!userId && !anonymousId && !traits) return false;

  const traitsHash = hashTraits(traits);
  const userIdChanged = userId !== last.userId;
  const traitsChanged = traitsHash !== (last.traitsHash ?? '');
  const hasChange = userIdChanged || (traits !== undefined && traitsChanged);

  if (!hasChange && !anonymousId) return true;

  await send(() => analytics.identify(userId, traits || {}, options));

  state.lastIdentity = {
    userId,
    anonymousId: anonymousId ?? last.anonymousId,
    traitsHash,
  };
  return true;
}

/** Resolve and apply the group mapping, once per change. False without a groupId. */
async function applyGroup(
  analytics: SegmentAnalytics,
  resolved: Record<string, unknown>,
  state: RuntimeState,
  options: SegmentEventOptions,
  send: Send,
): Promise<boolean> {
  const groupId = isString(resolved.groupId) ? resolved.groupId : undefined;
  if (!groupId) return false;

  const traits =
    isObject(resolved.traits) && !isArray(resolved.traits)
      ? resolved.traits
      : undefined;

  const last = state.lastGroup || {};
  const traitsHash = hashTraits(traits);
  const groupIdChanged = groupId !== last.groupId;
  const traitsChanged = traitsHash !== (last.traitsHash ?? '');
  if (!groupIdChanged && !traitsChanged) return true;

  await send(() => analytics.group(groupId, traits || {}, options));

  state.lastGroup = { groupId, traitsHash };
  return true;
}

/** Resolve and apply the page mapping. False when it resolved to nothing. */
async function applyPage(
  analytics: SegmentAnalytics,
  pageMapping: unknown,
  event: WalkerOS.Event,
  collector: unknown,
  options: SegmentEventOptions,
  send: Send,
): Promise<boolean> {
  // Boolean true → page() without page data (SDK auto-collect).
  if (pageMapping === true) {
    await send(() => analytics.page(null, null, {}, options));
    return true;
  }

  const resolved = await getMappingValue(
    event,
    pageMapping as Parameters<typeof getMappingValue>[1],
    { collector } as Parameters<typeof getMappingValue>[2],
  );
  if (!isObject(resolved)) return false;

  const category = isString(resolved.category) ? resolved.category : null;
  const name = isString(resolved.name) ? resolved.name : null;
  const properties =
    isObject(resolved.properties) && !isArray(resolved.properties)
      ? resolved.properties
      : {};

  await send(() => analytics.page(category, name, properties, options));
  return true;
}

export const destinationSegment: Destination = {
  type: 'segment',

  config: {},

  // Analytics.js loads in init, so it starts with the page. A consent-gated
  // destination is initialized only once its consent is granted.
  async init({ config, env }) {
    const apiKey = config.settings?.apiKey;
    if (!apiKey)
      throw new StepError('Segment needs settings.apiKey', { code: 'config' });
    const settings: Settings = { ...config.settings, apiKey };

    const _state: RuntimeState = { lastIdentity: {}, lastGroup: {} };
    // load() answers the instance at once, itself a thenable that settles
    // once Analytics.js is ready, so it is not awaited; a wrapped SDK may
    // answer the instance through a promise. The tuple keeps it unawaited.
    const [loaded] = await stepCall(
      async (): Promise<[unknown]> => {
        const result: unknown = loadAnalytics(getSegment(env), settings);
        return [
          isSegmentAnalytics(result) || !isThenable(result)
            ? result
            : await result,
        ];
      },
      'vendor-not-ready',
      'Segment load() failed',
    );
    if (!isSegmentAnalytics(loaded))
      throw new StepError('Segment load() returned no Analytics instance', {
        code: 'vendor-not-ready',
      });

    // The instance is also the promise of its load, settled once
    // Analytics.js is ready: a failed load fails the later pushes.
    if (isThenable(loaded))
      Promise.resolve(loaded).then(
        () => undefined,
        () => {
          _state.failed = true;
        },
      );
    _state.analytics = loaded;

    return { ...config, settings: { ...settings, _state } };
  },

  async push(event, context) {
    const { config, rule, collector, logger } = context;
    const settings: Partial<Settings> = config.settings || {};
    const state: RuntimeState = settings._state || {};
    const analytics = state.analytics;
    if (state.failed)
      throw new StepError('Segment Analytics.js failed to load', {
        code: 'vendor-not-loaded',
      });
    if (!analytics)
      throw new StepError('Segment not ready: init did not load Analytics.js', {
        code: 'not-ready',
      });

    const mappingSettings = rule?.settings || {};
    const options = buildEventOptions(event, settings);
    const send = createSend(context, event);

    // 1. Reset fires first so subsequent identity calls start clean.
    if (mappingSettings.reset !== undefined) {
      const resolved =
        typeof mappingSettings.reset === 'boolean'
          ? mappingSettings.reset
          : await getMappingValue(event, mappingSettings.reset, { collector });
      if (resolved) await release(analytics, state, send);
    }

    // 2. Identity - rule-level override wins over destination-level. The
    // userId settings.identify set is released once it resolves none (a
    // withdrawn consent, a logout); a rule's identify says nothing about
    // other events.
    const identifyMapping = mappingSettings.identify ?? settings.identify;
    if (identifyMapping !== undefined) {
      const resolved = await getMappingValue(event, identifyMapping, {
        collector,
      });
      const everyEvent = identifyMapping === settings.identify;
      const identified =
        isObject(resolved) && idText(resolved.userId) !== undefined;
      const released = everyEvent && !identified && state.identified;
      if (released) await release(analytics, state, send);
      const applied =
        isObject(resolved) &&
        (await applyIdentify(analytics, resolved, state, options, send));
      if (!applied && !released) skipped(logger, event, 'identify', 'identify');
      if (everyEvent && identified) state.identified = true;
    }

    // 3. Group - rule-level override wins over destination-level.
    const groupMapping = mappingSettings.group ?? settings.group;
    if (groupMapping !== undefined) {
      const resolved = await getMappingValue(event, groupMapping, {
        collector,
      });
      const applied =
        isObject(resolved) &&
        (await applyGroup(analytics, resolved, state, options, send));
      if (!applied) skipped(logger, event, 'group', 'group');
    }

    // 4. Page (explicit first-class Segment pattern)
    if (
      mappingSettings.page !== undefined &&
      !(await applyPage(
        analytics,
        mappingSettings.page,
        event,
        collector,
        options,
        send,
      ))
    )
      skipped(logger, event, 'page', 'page');

    // 5. Default track call unless rule opts out via silent.
    if (rule?.silent !== true) {
      const eventName = isString(rule?.name) ? rule.name : event.name;
      const properties = mappedData(context, { object: true }).data ?? {};

      await send(() => analytics.track(eventName, properties, options));
    }

    // A silent rule whose settings resolve nothing (or an identity or group
    // that is already current) sends nothing: a declared skip.
    settings._state = state;
  },
};

export default destinationSegment;
