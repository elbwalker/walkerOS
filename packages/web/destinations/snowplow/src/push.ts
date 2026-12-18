import type {
  Collector,
  WalkerOS,
  Logger,
  Mapping as MappingTypes,
} from '@walkeros/core';
import type {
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
  StepError,
} from '@walkeros/core';
import { SCHEMAS } from './types';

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
  actionName?: string,
  config?: Config,
  logger?: Logger.Instance,
  silent = false,
  remove: string[] = [],
): Promise<void> {
  const settings = config?.settings;
  const adapter = settings?._state?.adapter;

  if (!adapter)
    throw new StepError('Snowplow tracker not initialized', {
      code: 'not-ready',
    });
  const runtimeState = settings?._state;

  // Set userId once on first event where value is available
  if (settings?.userId && !runtimeState?.userIdSet) {
    const userId = await getMappingValue(event, settings.userId, { collector });
    if (userId && isString(userId)) {
      adapter.setUserId(userId);
      if (runtimeState) runtimeState.userIdSet = true;
    }
  }

  // Set page context when configured (calls setPageType from ecommerce plugin)
  if (settings?.page) {
    const pageType = await getMappingValue(event, settings.page.type, {
      collector,
    });
    if (pageType && isString(pageType)) {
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
      if (runtimeState?.page !== pageJson) {
        adapter.setPageType(page);
        if (runtimeState) runtimeState.page = pageJson;
      }
    }
  }

  // A silent rule runs the identity and page side effects above and sends
  // no event
  if (silent) return;

  // Handle structured events (bypasses self-describing events)
  if (mapping.struct) {
    await handleStructuredEvent(event, mapping.struct, adapter, collector);
    return;
  }

  // Handle page view events (only when explicitly configured)
  if (settings?.pageViewEvent && event.name === settings.pageViewEvent) {
    adapter.trackPageView();
    return;
  }

  // Handle self-describing events
  if (!actionName)
    throw new StepError('Snowplow rule has no action name', {
      code: 'missing-input',
    });

  const actionSchema =
    mapping.snowplow?.actionSchema ||
    settings?.snowplow?.actionSchema ||
    SCHEMAS.ACTION;

  const context = await buildContext(event, mapping, collector);

  // Build event data based on schema type
  let eventData: WalkerOS.AnyObject = {};

  // The collector's data with the rule's settings.data over it (e.g.,
  // percent_progress), the rule's remove holding over both
  const own =
    isObject(mapping.data) && 'map' in mapping.data
      ? await getMappingValue(event, mapping.data, { collector, event })
      : undefined;
  if (data || isObject(own)) {
    eventData = assign(data ?? {}, isObject(own) ? own : {});
    for (const path of remove) eventData = deleteByPath(eventData, path);
  } else if (actionSchema === SCHEMAS.ACTION) {
    // Ecommerce pattern: include type field
    eventData = { type: actionName };
  }
  // else: empty data {} for marker events (media play/pause/etc.)

  adapter.trackSelfDescribingEvent({
    event: { schema: actionSchema, data: eventData as WalkerOS.Properties },
    context: context.length > 0 ? context : undefined,
  });
}

/**
 * Build Snowplow context array from mapping.context definitions
 *
 * Applies data mappings to each context entity.
 * Supports loop expansion: when contextDef.data contains a loop definition,
 * creates multiple context entities (one per array item).
 */
async function buildContext(
  event: WalkerOS.Event,
  mapping: Mapping,
  collector: Collector.Instance,
): Promise<SelfDescribingJson<WalkerOS.Properties>[]> {
  const contexts: SelfDescribingJson<WalkerOS.Properties>[] = [];

  if (!isArray(mapping.context)) {
    return contexts;
  }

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
        for (const item of sourceArray) {
          const mappedData = await getMappingValue(
            item,
            itemMapping as MappingTypes.Data,
            { collector },
          );

          if (isObject(mappedData)) {
            contexts.push({
              schema: contextDef.schema,
              data: mappedData as WalkerOS.Properties,
            });
          }
        }
      }
    } else {
      // Original behavior: single context entity
      const mappedData = await getMappingValue(
        event,
        { map: contextDef.data },
        { collector },
      );

      if (isObject(mappedData)) {
        contexts.push({
          schema: contextDef.schema,
          data: mappedData as WalkerOS.Properties,
        });
      }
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
  const rawValue = struct.value
    ? await getMappingValue(event, struct.value, { collector })
    : undefined;

  // Convert value to number if present
  const value = rawValue !== undefined ? Number(rawValue) : undefined;

  adapter.trackStructEvent({
    category,
    action,
    ...(label && isString(label) && { label }),
    ...(property && isString(property) && { property }),
    ...(value !== undefined && isNumber(value) && !isNaN(value) && { value }),
  });
}
