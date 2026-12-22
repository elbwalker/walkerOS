import type { Logger, WalkerOS } from '@walkeros/core';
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
import { claimVendorAccount, getEnv } from '@walkeros/web-core';
import posthogSDK from 'posthog-js';
import type {
  Destination,
  Env,
  PostHogSDK,
  RuntimeState,
  Settings,
} from './types';

// Types export
export * as DestinationPostHog from './types';

/**
 * Resolve the PostHog SDK: the named instance init returned, else the
 * caller-provided mock when available (tests), otherwise the real
 * `posthog-js` default export.
 * Matches @walkeros/web-destination-clarity and
 * @walkeros/server-destination-gcp (BigQuery).
 */
function getPostHog(env: Env | undefined, settings?: unknown): PostHogSDK {
  const state = isObject(settings) ? settings._state : undefined;
  const instance = isObject(state) ? state.instance : undefined;
  if (isPostHogSDK(instance)) return instance;
  return env?.posthog ?? (posthogSDK as unknown as PostHogSDK);
}

function isPostHogSDK(value: unknown): value is PostHogSDK {
  return isObject(value) && typeof value.capture === 'function';
}

/** An id as text: walkerOS's tagging casts `id:12345` to a number. */
function idText(value: unknown): string | undefined {
  if (Number.isFinite(value)) return String(value);
  return isString(value) && value !== '' ? value : undefined;
}

/**
 * Releases the identified person: PostHog starts a new anonymous visitor.
 * reset() also forgets the visitor's opt-in or opt-out, so it is given again.
 */
async function release(
  posthog: PostHogSDK,
  state: RuntimeState,
): Promise<void> {
  await stepCall(
    () => {
      const choice = posthog.get_explicit_consent_status();
      posthog.reset();
      if (choice === 'granted')
        posthog.opt_in_capturing({ captureEventName: false });
      if (choice === 'denied') posthog.opt_out_capturing();
    },
    'transport',
    'PostHog reset failed',
  );
  state.lastIdentity = {};
  state.lastGroup = {};
  state.identified = false;
}

/**
 * Resolve the identify mapping value, call the right SDK method.
 *
 * - If `distinctId` is present and has changed since last push (or props present):
 *     posthog.identify(distinctId, $set?, $set_once?)
 * - If `distinctId` is absent but $set/$set_once exist:
 *     posthog.setPersonProperties($set, $set_once)
 * - If nothing resolves or distinctId unchanged and no props: no-op
 *
 * Returns the updated lastIdentity snapshot.
 */
async function applyIdentity(
  posthog: PostHogSDK,
  resolved: Record<string, unknown>,
  lastIdentity: RuntimeState['lastIdentity'] = {},
): Promise<{
  lastIdentity: NonNullable<RuntimeState['lastIdentity']>;
  applied: boolean;
}> {
  let applied = false;
  const updated = { ...lastIdentity };

  const distinctId = idText(resolved.distinctId);
  const $set = isObject(resolved.$set)
    ? (resolved.$set as Record<string, unknown>)
    : undefined;
  const $setOnce = isObject(resolved.$set_once)
    ? (resolved.$set_once as Record<string, unknown>)
    : undefined;

  if (distinctId) {
    if (distinctId !== lastIdentity.distinctId || $set || $setOnce) {
      await stepCall(
        () =>
          $set || $setOnce
            ? posthog.identify(distinctId, $set, $setOnce)
            : posthog.identify(distinctId),
        'transport',
        'PostHog identify failed',
      );
      updated.distinctId = distinctId;
    }
    applied = true;
  } else if ($set || $setOnce) {
    await stepCall(
      () => posthog.setPersonProperties($set, $setOnce),
      'transport',
      'PostHog setPersonProperties failed',
    );
    applied = true;
  }

  return { lastIdentity: updated, applied };
}

/**
 * Resolve the group mapping value, call posthog.group(type, key, properties?).
 * Like identity, group changes are tracked in runtime state: re-fired when
 * type or key changes, or whenever properties are present.
 */
async function applyGroup(
  posthog: PostHogSDK,
  resolved: Record<string, unknown>,
  lastGroup: RuntimeState['lastGroup'] = {},
): Promise<{
  lastGroup: NonNullable<RuntimeState['lastGroup']>;
  applied: boolean;
}> {
  let applied = false;
  const updated = { ...lastGroup };
  const type = resolved.type;
  const key = resolved.key;
  const properties = isObject(resolved.properties)
    ? (resolved.properties as Record<string, unknown>)
    : undefined;

  if (isString(type) && isString(key)) {
    if (type !== lastGroup.type || key !== lastGroup.key || properties) {
      await stepCall(
        () => posthog.group(type, key, properties),
        'transport',
        'PostHog group failed',
      );
      updated.type = type;
      updated.key = key;
    }
    applied = true;
  }

  return { lastGroup: updated, applied };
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
  logger.debug(`PostHog skipped ${call}: ${key} resolved to nothing`, {
    event: event.name,
  });
}

export const destinationPostHog: Destination = {
  type: 'posthog',

  config: {},

  async init({ config, env }) {
    // A copy, so the destructure below does not read keys off the live settings
    const settings = { ...config.settings };
    if (!settings.apiKey)
      throw new StepError('PostHog needs settings.apiKey', { code: 'config' });

    const posthog = getPostHog(env as Env | undefined);

    const {
      apiKey,
      instanceName,
      optIn: _optIn,
      loaded,
      identify: _identify,
      group: _group,
      _state: _existingState,
      ...posthogOptions
    } = settings;

    // walkerOS defaults that override PostHog defaults: walkerOS sources
    // handle event capture, so turn off PostHog's own.
    const options = {
      autocapture: false,
      capture_pageview: false,
      capture_pageleave: false,
      ...posthogOptions,
    };

    // posthog-js inits an instance once and ignores a later init, so a
    // second setup on the same instance would send to the first one's project
    claimVendorAccount(
      instanceName ? `posthog:${instanceName}` : 'posthog',
      apiKey,
      getEnv(env).document,
      options,
    );

    // posthog.init() is synchronous and returns the instance it initialized.
    // Its `loaded` callback runs the operator's own after ours. We wait up to
    // one microtask for it to fire so the destination is truly ready before
    // returning; otherwise we resolve immediately so tests with no-op mocks
    // don't hang.
    let loadedFired = false;
    const instance = await stepCall(
      () =>
        posthog.init(
          apiKey,
          {
            ...options,
            loaded: (sdk) => {
              loadedFired = true;
              loaded?.(sdk);
            },
          },
          instanceName,
        ),
      'vendor-not-ready',
      'PostHog init failed',
    );
    if (!loadedFired) {
      await Promise.resolve();
    }
    // Without its instance, push would send to the primary one's project
    if (instanceName && !instance)
      throw new StepError(
        `PostHog init returned no instance named ${instanceName}`,
        { code: 'vendor-not-ready' },
      );

    const _state: RuntimeState = {
      lastIdentity: {},
      lastGroup: {},
      ...(instanceName ? { instance } : {}),
    };
    return { ...config, settings: { ...settings, _state } };
  },

  async push(event, context) {
    const { config, rule, env, collector, logger, id } = context;
    const settings = (config.settings || {}) as Settings;
    const posthog = getPostHog(env as Env | undefined, settings);
    const mappingSettings = rule?.settings || {};
    const state: RuntimeState = settings._state || {};

    // 1. Reset - fires first so subsequent identity calls start clean.
    if (mappingSettings.reset !== undefined) {
      const resolved =
        typeof mappingSettings.reset === 'boolean'
          ? mappingSettings.reset
          : await getMappingValue(event, mappingSettings.reset, {
              collector,
            });
      if (resolved) await release(posthog, state);
    }

    // 2. Identity - rule-level override wins over destination-level. The id
    // settings.identify set is released once it resolves none (a withdrawn
    // consent, a logout); a rule's identify says nothing about other events.
    const identifyMapping = mappingSettings.identify ?? settings.identify;
    if (identifyMapping !== undefined) {
      const resolved = await getMappingValue(event, identifyMapping, {
        collector,
      });
      const everyEvent = identifyMapping === settings.identify;
      const identified =
        isObject(resolved) && idText(resolved.distinctId) !== undefined;
      const released = everyEvent && !identified && state.identified;
      if (released) await release(posthog, state);
      const identity = isObject(resolved)
        ? await applyIdentity(posthog, resolved, state.lastIdentity)
        : undefined;
      if (identity?.applied) state.lastIdentity = identity.lastIdentity;
      else if (!released) skipped(logger, event, 'identify', 'identify');
      if (everyEvent && identified) state.identified = true;
    }

    // 3. Group - rule-level override wins over destination-level.
    const groupMapping = mappingSettings.group ?? settings.group;
    if (groupMapping !== undefined) {
      const resolved = await getMappingValue(event, groupMapping, {
        collector,
      });
      const group = isObject(resolved)
        ? await applyGroup(posthog, resolved, state.lastGroup)
        : undefined;
      if (group?.applied) state.lastGroup = group.lastGroup;
      else skipped(logger, event, 'group', 'group');
    }

    // 4. Default capture - unless rule opts out via silent.
    if (rule?.silent !== true) {
      const eventName = isString(rule?.name) ? rule.name : event.name;
      const properties = mappedData(context, { object: true }).data ?? {};
      const captured = await stepCall(
        () =>
          posthog.capture(eventName, properties, {
            timestamp: new Date(event.timestamp),
          }),
        'transport',
        'PostHog capture failed',
      );
      // posthog-js answers nothing for an event it drops (a bot, its rate
      // limit, before_send): one ERROR line while the push, a hand-off, stays done.
      if (captured === undefined)
        reportCause(
          collector,
          logger,
          { step: stepId('destination', id), code: 'vendor-error' },
          'PostHog did not capture the event',
          { event: event.name },
        );
    }

    // A silent rule whose mappings resolve nothing sends nothing: a declared
    // skip, not a failure. Persist state. walkerOS destinations are long-lived singletons so
    // mutating settings in place is safe (Snowplow precedent).
    settings._state = state;
  },

  // The destination's required consent decides on the whole consent state,
  // as it gates the pushes (ungated, the optIn consent the operator names),
  // and only a change that names a required key reaches PostHog: a
  // revocation opts out, a grant opts in. Each opt-in captures an $opt_in
  // event, so only a visitor not opted in yet gets one.
  async on(type, { config, data, env, collector }) {
    const optIn =
      isObject(config.settings) && isObject(config.settings.optIn)
        ? config.settings.optIn
        : {};
    const required =
      config.consent ??
      Object.fromEntries(
        Object.entries(optIn).map(([key, value]) => [key, value === true]),
      );
    if (type !== 'consent' || !required || !isObject(data)) return;
    if (!Object.keys(required).some((key) => key in data)) return;

    const posthog = getPostHog(env as Env | undefined, config.settings);
    const granted = getGrantedConsent(required, collector.consent) !== false;
    await stepCall(
      () => {
        if (!granted) posthog.opt_out_capturing();
        else if (!posthog.has_opted_in_capturing()) posthog.opt_in_capturing();
      },
      'consent-not-applied',
      'PostHog did not take the consent update',
    );
  },
};

export default destinationPostHog;
