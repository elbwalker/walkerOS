import {
  getGrantedConsent,
  getMappingValue,
  isNumber,
  isObject,
  isString,
  reportCause,
  StepError,
  stepCall,
  stepId,
} from '@walkeros/core';
import * as optimizelySDK from '@optimizely/optimizely-sdk';
import type {
  Destination,
  Env,
  OptimizelyEventDispatcher,
  OptimizelyEventStore,
  OptimizelySDK as OptimizelySDKType,
  RuntimeState,
  Settings,
} from './types';

// Types export
export * as DestinationOptimizely from './types';

/**
 * Resolve the Optimizely SDK: use the caller-provided mock when available
 * (tests), otherwise fall back to the real @optimizely/optimizely-sdk.
 */
function getOptimizely(env: Env | undefined): OptimizelySDKType {
  if (env?.optimizely) return env.optimizely;
  return optimizelySDK as unknown as OptimizelySDKType;
}

/** An event store that keeps nothing past the page. */
function memoryStore(): OptimizelyEventStore {
  const entries = new Map<string, string>();
  return {
    operation: 'sync',
    set: (key, value) => {
      entries.set(key, value);
    },
    get: (key) => entries.get(key),
    remove: (key) => {
      entries.delete(key);
    },
    getKeys: () => [...entries.keys()],
  };
}

export const destinationOptimizely: Destination = {
  type: 'optimizely',

  config: {},

  async init({ config, env, collector, logger, id }) {
    const settings = config.settings;
    if (!settings?.sdkKey || settings.userId === undefined)
      throw new StepError(
        `Optimizely needs settings ${[
          ...(settings?.sdkKey ? [] : ['sdkKey']),
          ...(settings?.userId === undefined ? ['userId'] : []),
        ].join(' and ')}`,
        { code: 'config' },
      );

    const sdk = getOptimizely(env as Env | undefined);
    const _state: RuntimeState = {};

    // The SDK reports refusals and failures only here: one ERROR line each,
    // the user id masked
    const report = (message: string, text: string) =>
      reportCause(
        collector,
        logger,
        { step: stepId('destination', id), code: 'vendor-error' },
        message,
        {
          error: _state.lastUserId
            ? text.split(_state.lastUserId).join('[userId]')
            : text,
        },
      );

    // Consent is read at each send, so a revocation also stops what the SDK
    // queued, stored or flushes when the page unloads.
    const gated = (
      dispatcher: OptimizelyEventDispatcher,
    ): OptimizelyEventDispatcher => ({
      dispatchEvent: (request) =>
        getGrantedConsent(config.consent, collector.consent) !== false
          ? dispatcher.dispatchEvent(request)
          : Promise.resolve({}),
    });

    const { sdkKey } = settings;
    const configManager = await stepCall(
      () =>
        sdk.createPollingProjectConfigManager({
          sdkKey,
          autoUpdate: settings.autoUpdate ?? true,
          updateInterval: settings.updateInterval ?? 60000,
        }),
      'vendor-not-ready',
      'Optimizely config manager failed to start',
    );

    const eventProcessor = await stepCall(
      () =>
        sdk.createBatchEventProcessor({
          batchSize: settings.batchSize ?? 10,
          flushInterval: settings.flushInterval ?? 1000,
          eventDispatcher: gated(sdk.eventDispatcher),
          closingEventDispatcher: gated(
            sdk.getSendBeaconEventDispatcher() ?? sdk.eventDispatcher,
          ),
          ...(settings.eventStore === 'memory' && {
            eventStore: memoryStore(),
          }),
        }),
      'vendor-not-ready',
      'Optimizely event processor failed to start',
    );

    const client = await stepCall(
      () =>
        sdk.createInstance({
          projectConfigManager: configManager,
          eventProcessor: eventProcessor,
          logger: sdk.createLogger({
            level: sdk.WARN,
            logHandler: {
              log: (level, message) => {
                if (level >= 2)
                  report('Optimizely reported a problem', message);
              },
            },
          }),
          errorNotifier: sdk.createErrorNotifier({
            handleError: (error) =>
              report('Optimizely reported an error', error.message),
          }),
        }),
      'vendor-not-ready',
      'Optimizely client failed to start',
    );
    const ready = await stepCall(
      () => client.onReady(),
      'vendor-not-ready',
      'Optimizely client did not become ready',
    );
    if (isObject(ready) && ready.success === false)
      throw new StepError('Optimizely client did not become ready', {
        code: 'vendor-not-ready',
      });

    _state.client = client;

    return { ...config, settings: { ...settings, _state } };
  },

  async push(event, { config, rule, env, collector, logger, id }) {
    const settings = (config.settings || {}) as Settings;
    const state: RuntimeState = settings._state || {};
    const mappingSettings = rule?.settings || {};

    const { client } = state;
    if (!client)
      throw new StepError('Optimizely client is not running', {
        code: 'not-ready',
      });

    // 1. Resolve userId
    const userIdMapping = settings.userId;
    let userId: string | undefined;
    if (userIdMapping !== undefined) {
      const resolved = await getMappingValue(event, userIdMapping, {
        collector,
      });
      // walkerOS's tagging casts `id:12345` to a number
      if (Number.isFinite(resolved)) userId = String(resolved);
      else if (isString(resolved)) userId = resolved;
    }

    // Fallback: no userId means we cannot create a user context
    if (!userId)
      throw new StepError(
        'Optimizely needs a userId, settings.userId resolved to nothing',
        {
          code: 'missing-input',
        },
      );

    // 2. Resolve destination-level attributes
    let baseAttributes: Record<string, unknown> | undefined;
    if (settings.attributes !== undefined) {
      const resolved = await getMappingValue(event, settings.attributes, {
        collector,
      });
      if (isObject(resolved)) {
        baseAttributes = resolved as Record<string, unknown>;
      }
    }

    // 3. Build the event tags before any SDK call, so a failing event sets
    // nothing on the user context
    const tracked = rule?.silent !== true;
    const eventTags: Record<string, unknown> = {};
    const crossed: string[] = [];
    if (tracked) {
      // Resolve eventTags mapping first (so revenue/value can override)
      if (mappingSettings.eventTags !== undefined) {
        const resolved = await getMappingValue(
          event,
          mappingSettings.eventTags,
          { collector },
        );
        if (resolved !== undefined && !isObject(resolved))
          throw new StepError('Optimizely eventTags is not an object', {
            code: 'mapping',
          });
        if (isObject(resolved)) Object.assign(eventTags, resolved);
      }

      // Revenue is an integer in cents, value a number; sent as mapped
      if (mappingSettings.revenue !== undefined) {
        const revenue = await getMappingValue(event, mappingSettings.revenue, {
          collector,
        });
        if (revenue !== undefined) {
          eventTags.revenue = revenue;
          if (!Number.isInteger(revenue)) crossed.push('revenue');
        }
      }
      if (mappingSettings.value !== undefined) {
        const value = await getMappingValue(event, mappingSettings.value, {
          collector,
        });
        if (value !== undefined) {
          eventTags.value = value;
          if (!isNumber(value)) crossed.push('value');
        }
      }
    }

    // 4. Create the user context for a new user and without an attribute that
    // resolves no more, which the SDK cannot remove; else set changed ones
    const withdrawn = Object.keys(state.lastAttributes ?? {}).some(
      (key) => baseAttributes?.[key] === undefined,
    );
    if (userId !== state.lastUserId || !state.userContext || withdrawn) {
      const userContext = await stepCall(
        () => client.createUserContext(userId, baseAttributes),
        'transport',
        'Optimizely createUserContext failed',
      );
      if (!userContext)
        throw new StepError('Optimizely could not create a user context', {
          code: 'transport',
        });
      state.userContext = userContext;
      state.lastUserId = userId;
    } else if (baseAttributes) {
      const context = state.userContext;
      const last = state.lastAttributes ?? {};
      for (const [key, value] of Object.entries(baseAttributes)) {
        if (last[key] === value) continue;
        await stepCall(
          () => context.setAttribute(key, value),
          'transport',
          'Optimizely setAttribute failed',
        );
      }
    }
    state.lastAttributes = baseAttributes;

    const userContext = state.userContext;
    if (!userContext)
      throw new StepError('Optimizely has no user context', {
        code: 'not-ready',
      });

    // 5. Per-event attributes via setAttribute
    if (mappingSettings.attributes !== undefined) {
      const resolved = await getMappingValue(
        event,
        mappingSettings.attributes,
        { collector },
      );
      if (isObject(resolved)) {
        for (const [key, value] of Object.entries(
          resolved as Record<string, unknown>,
        )) {
          await stepCall(
            () => userContext.setAttribute(key, value),
            'transport',
            'Optimizely setAttribute failed',
          );
        }
      }
    }

    // 6. Track event (unless silent: true)
    if (tracked) {
      const eventKey = isString(mappingSettings.eventKey)
        ? mappingSettings.eventKey
        : isString(rule?.name)
          ? rule.name
          : event.name;

      if (crossed.length)
        reportCause(
          collector,
          logger,
          { step: stepId('destination', id), code: 'mapping' },
          'Optimizely sends mapped values past its documented types',
          { event: event.name, mappingKey: crossed.join(', ') },
          'warn',
        );

      await stepCall(
        () => userContext.trackEvent(eventKey, eventTags),
        'transport',
        'Optimizely trackEvent failed',
      );
    }

    // Persist state mutations
    settings._state = state;
  },

  destroy({ config }) {
    const settings = (config?.settings || {}) as Settings;
    const state = settings._state;
    if (state?.client) {
      state.client.close();
      state.client = undefined;
      state.userContext = undefined;
    }
  },
};

export default destinationOptimizely;
