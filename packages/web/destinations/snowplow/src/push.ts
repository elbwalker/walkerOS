import type {
  Collector,
  WalkerOS,
  Logger,
  Mapping as MappingTypes,
} from '@walkeros/core';
import type {
  CommonEventProperties,
  SnowplowAdapter,
  SelfDescribingJson,
  Mapping,
  StructuredEventMapping,
  Config,
} from './types';
import {
  assign,
  deleteByPath,
  isObject,
  isArray,
  getMappingValue,
  isString,
  isNumber,
  reportCause,
  StepError,
} from '@walkeros/core';
import { ACTIONS, REQUIRED_FIELDS, SCHEMAS } from './types';

const ACTION_TYPES: string[] = Object.values(ACTIONS);

/** One line about a mapped value, naming its mapping key. */
type Report = (
  message: string,
  mappingKey: string,
  level?: 'warn' | 'error',
) => void;

/**
 * Check if context data definition contains a loop
 *
 * Loop format: { loop: [scope, itemMapping] }
 */
function isLoopContextData(
  data: unknown,
): data is { loop: [unknown, unknown] } {
  return (
    isObject(data) &&
    'loop' in data &&
    isArray(data.loop) &&
    data.loop.length === 2
  );
}

/**
 * Push event to Snowplow
 *
 * Processes mapping.context to build Snowplow context entities.
 * Each context entry has a schema and data mapping that is applied to the event.
 *
 * @param actionName - Action type from rule.name (e.g., ACTIONS.ADD_TO_CART)
 */
export async function pushSnowplowEvent(
  event: WalkerOS.Event,
  mapping: Mapping,
  data: WalkerOS.AnyObject | undefined,
  collector: Collector.Instance,
  actionName: string | undefined,
  config: Config,
  logger: Logger.Instance,
  silent = false,
  remove: string[] = [],
): Promise<void> {
  const settings = config.settings;
  const runtimeState = settings?._state;
  const adapter = runtimeState?.adapter;

  if (!settings || !runtimeState || !adapter)
    throw new StepError('Snowplow tracker not initialized', {
      code: 'not-ready',
    });

  const report: Report = (message, mappingKey, level = 'warn') =>
    reportCause(
      collector,
      logger,
      { step: runtimeState.step, code: 'mapping' },
      message,
      { event: event.name, mappingKey },
      level,
    );

  // The user id follows each event: a changed one is set, null once it
  // stops resolving (a logout), so the next person gets no earlier id
  if (settings.userId) {
    const userId = await getMappingValue(event, settings.userId, { collector });
    if (userId === undefined || userId === null) {
      if (runtimeState.userId !== undefined) {
        adapter.setUserId(null);
        runtimeState.userId = undefined;
      }
    } else if (userId !== runtimeState.userId) {
      if (!isString(userId)) report('Snowplow userId is no string', 'userId');
      adapter.setUserId(userId);
      runtimeState.userId = userId;
    }
  }

  // Set page context when configured (calls setPageType from ecommerce plugin)
  if (settings.page) {
    const pageType = await getMappingValue(event, settings.page.type, {
      collector,
    });
    if (!pageType || !isString(pageType)) {
      // The ecommerce plugin has no call that removes the page entity
      if (runtimeState.page)
        report(
          'Snowplow keeps the earlier page type: give page.type a fallback',
          'page.type',
          'error',
        );
    } else {
      const page: { type: string; language?: string; locale?: string } = {
        type: pageType,
      };

      // Add optional language if configured and resolves to string
      if (settings.page.language) {
        const language = await getMappingValue(event, settings.page.language, {
          collector,
        });
        if (language && isString(language)) {
          page.language = language;
        }
      }

      // Add optional locale if configured and resolves to string
      if (settings.page.locale) {
        const locale = await getMappingValue(event, settings.page.locale, {
          collector,
        });
        if (locale && isString(locale)) {
          page.locale = locale;
        }
      }

      // Only call setPageType if page changed (dedupe based on JSON string)
      const pageJson = JSON.stringify(page);
      if (runtimeState.page !== pageJson) {
        adapter.setPageType(page);
        runtimeState.page = pageJson;
      }
    }
  }

  // A silent rule runs the identity and page side effects above and sends
  // no event
  if (silent) return;

  // The event's own time, also for events sent after a consent hold
  const timestamp: CommonEventProperties['timestamp'] = {
    type: 'dtm',
    value: event.timestamp,
  };

  // Handle structured events (bypasses self-describing events)
  if (mapping.struct) {
    await handleStructuredEvent(
      event,
      mapping.struct,
      adapter,
      collector,
      timestamp,
      report,
    );
    return;
  }

  // Handle page view events (only when explicitly configured)
  if (settings.pageViewEvent && event.name === settings.pageViewEvent) {
    const context = await buildContext(
      event,
      mapping,
      collector,
      logger,
      report,
    );
    adapter.trackPageView({
      ...(context.length > 0 && { context }),
      timestamp,
    });
    return;
  }

  // Handle self-describing events
  if (!actionName)
    throw new StepError('Snowplow rule has no action name', {
      code: 'missing-input',
    });

  const actionSchema =
    mapping.snowplow?.actionSchema ||
    settings.snowplow?.actionSchema ||
    SCHEMAS.ACTION;
  if (actionSchema === SCHEMAS.ACTION && !ACTION_TYPES.includes(actionName))
    report('Snowplow action type is outside the action schema', 'name');

  const context = await buildContext(event, mapping, collector, logger, report);

  // The collector's data with the rule's settings.data over it (e.g.,
  // percent_progress), the rule's remove holding over both. The action
  // schema requires type, so its data starts from it; other schemas start
  // empty (marker events such as media play/pause send {}).
  const own =
    isObject(mapping.data) && 'map' in mapping.data
      ? await getMappingValue(event, mapping.data, { collector, event })
      : undefined;
  let eventData: WalkerOS.AnyObject = assign(
    assign(actionSchema === SCHEMAS.ACTION ? { type: actionName } : {}, data),
    isObject(own) ? own : {},
  );
  for (const path of remove) eventData = deleteByPath(eventData, path);

  adapter.trackSelfDescribingEvent({
    event: { schema: actionSchema, data: eventData as WalkerOS.Properties },
    context: context.length > 0 ? context : undefined,
    timestamp,
  });
}

/**
 * Build Snowplow context array from mapping.context definitions
 *
 * Applies data mappings to each context entity.
 * Supports loop expansion: when contextDef.data contains a loop definition,
 * creates multiple context entities (one per array item).
 * An entity that resolves to nothing is left out (DEBUG); a known entity
 * without a field its schema requires is sent with a WARN.
 */
async function buildContext(
  event: WalkerOS.Event,
  mapping: Mapping,
  collector: Collector.Instance,
  logger: Logger.Instance,
  report: Report,
): Promise<SelfDescribingJson<WalkerOS.Properties>[]> {
  const contexts: SelfDescribingJson<WalkerOS.Properties>[] = [];

  if (!isArray(mapping.context)) {
    return contexts;
  }

  const add = (schema: string, data: WalkerOS.Property | undefined) => {
    if (!isObject(data) || !Object.keys(data).length) {
      logger.debug(`Snowplow skipped entity ${schema}: resolved to nothing`, {
        event: event.name,
      });
      return;
    }
    const missing = (REQUIRED_FIELDS[schema] ?? []).filter(
      (field) => data[field] === undefined,
    );
    if (missing.length)
      report(
        `Snowplow entity ${schema} lacks ${missing.join(', ')}`,
        'context',
      );
    contexts.push({ schema, data });
  };

  for (const contextDef of mapping.context) {
    if (!isObject(contextDef) || !contextDef.schema) {
      continue;
    }

    // Check if this is a loop expansion
    if (isLoopContextData(contextDef.data)) {
      const [scope, itemMapping] = contextDef.data.loop;

      // Get the source array using getMappingValue with the scope
      const sourceArray = await getMappingValue(event, scope as string, {
        collector,
      });

      if (isArray(sourceArray)) {
        // Apply the item mapping to each element and create a context entity for each
        for (const item of sourceArray)
          add(
            contextDef.schema,
            await getMappingValue(item, itemMapping as MappingTypes.Data, {
              collector,
            }),
          );
      }
    } else {
      // Single context entity
      add(
        contextDef.schema,
        await getMappingValue(event, { map: contextDef.data }, { collector }),
      );
    }
  }

  return contexts;
}

/**
 * Handle structured events via trackStructEvent
 *
 * Bypasses self-describing events entirely. Resolves mapping values
 * and calls Snowplow's trackStructEvent with category, action, label,
 * property, and value.
 */
async function handleStructuredEvent(
  event: WalkerOS.Event,
  struct: StructuredEventMapping,
  adapter: SnowplowAdapter,
  collector: Collector.Instance,
  timestamp: CommonEventProperties['timestamp'],
  report: Report,
): Promise<void> {
  // Resolve required fields
  const category = await getMappingValue(event, struct.category, { collector });
  const action = await getMappingValue(event, struct.action, { collector });

  // Category and action are required: without them nothing can be sent
  if (!category || !isString(category))
    throw new StepError('Snowplow struct event needs a category string', {
      code: 'missing-input',
    });
  if (!action || !isString(action))
    throw new StepError('Snowplow struct event needs an action string', {
      code: 'missing-input',
    });

  // Resolve optional fields
  const label = struct.label
    ? await getMappingValue(event, struct.label, { collector })
    : undefined;
  const property = struct.property
    ? await getMappingValue(event, struct.property, { collector })
    : undefined;
  const value = struct.value
    ? await getMappingValue(event, struct.value, { collector })
    : undefined;

  // Sent as resolved, each off-type field with one WARN
  if (label !== undefined && !isString(label))
    report('Snowplow struct label is no string', 'struct.label');
  if (property !== undefined && !isString(property))
    report('Snowplow struct property is no string', 'struct.property');
  if (value !== undefined && !isNumber(value))
    report('Snowplow struct value is no number', 'struct.value');

  adapter.trackStructEvent({
    category,
    action,
    ...(label !== undefined && { label }),
    ...(property !== undefined && { property }),
    ...(value !== undefined && { value }),
    timestamp,
  });
}
