import type { Mapping, WalkerOS, Collector, Logger } from './types';
import { deleteByPath, setByPath } from './byPath';
import { isArray, isDefined, isObject, isThenable } from './is';
import { isMappingRoot } from './cache';
import { assign } from './assign';
import { flattenIncludeSections } from './include';
import { resolveMappingValue } from './mappingValue';
import type { ValueTrace } from './mappingValue';
import { FatalError } from './fatalError';
import { StepError } from './stepError';
import { getErrorMessage } from './getErrorMessage';
import { reportCause } from './causeLog';

/**
 * Async form of `matchMappingRule`.
 * Gets the mapping for an event.
 *
 * @param event The event to get the mapping for (can be partial or full).
 * @param mapping The mapping rules.
 * @param collector Required to evaluate rule-level conditions against the unified Context. Legacy callers may omit; rule-level conditions then run without a context and a throw propagates (defensive).
 * @returns The mapping result.
 */
export async function getMappingEvent(
  event: WalkerOS.DeepPartialEvent | WalkerOS.PartialEvent | WalkerOS.Event,
  mapping?: Mapping.Rules,
  collector?: Collector.Instance,
): Promise<Mapping.Result> {
  return matchMappingRule(event, mapping, collector);
}

/**
 * The rule lists an event name can match, in lookup order: `entity action`,
 * `entity *`, `* action`, `* *`, each once and only where rules exist. The
 * one key lookup for matching and for the rename check.
 */
export function getMappingCandidates(
  name: string | undefined,
  mapping?: Mapping.Rules,
): Array<{ key: string; rules: Mapping.Rule | Mapping.Rule[] }> {
  const [entity, action] = (name || '').split(' ');
  if (!mapping || !entity || !action) return [];
  const candidates: Array<{
    key: string;
    rules: Mapping.Rule | Mapping.Rule[];
  }> = [];
  for (const [e, a] of [
    [entity, action],
    [entity, '*'],
    ['*', action],
    ['*', '*'],
  ]) {
    const key = `${e} ${a}`;
    const rules = mapping[e]?.[a];
    if (rules && !candidates.some((c) => c.key === key))
      candidates.push({ key, rules });
  }
  return candidates;
}

/**
 * Selects the mapping rule for an event: the candidates in lookup order, in
 * each the first rule whose condition passes; a candidate whose conditions
 * all fail falls through to the next. Synchronous unless a condition returns
 * a promise; from there the rest is awaited in order.
 */
export function matchMappingRule(
  event: WalkerOS.DeepPartialEvent | WalkerOS.PartialEvent | WalkerOS.Event,
  mapping?: Mapping.Rules,
  collector?: Collector.Instance,
): WalkerOS.PromiseOrValue<Mapping.Result> {
  const [entity, action] = (event.name || '').split(' ');
  if (!mapping || !entity || !action) return {};

  // A condition that throws or rejects fails the event: falling through to
  // the next rule would release an event the throwing rule meant to stop or
  // strip. A FatalError propagates as is.
  const onConditionError = (err: unknown, key: string): never => {
    if (err instanceof FatalError) throw err;
    throw new StepError(
      `mapping rule condition failed at "${key}": ${getErrorMessage(err)}`,
      { code: 'mapping', retryable: false, cause: err },
    );
  };

  // Synchronous unless the condition returns a promise.
  const matchesRule = (
    rule: Mapping.Rule,
    key: string,
  ): boolean | Promise<boolean> => {
    const { condition } = rule;
    if (!condition) return true;
    let result: WalkerOS.PromiseOrValue<boolean>;
    try {
      // Without a collector there is no Context: the condition runs without
      // one. Internal callers always pass a collector (defensive branch).
      result = collector
        ? condition(event, {
            event,
            mapping: rule,
            collector,
            logger: collector.logger,
            consent: ((isObject(event) &&
              (event as WalkerOS.PartialEvent).consent) ||
              collector.consent) as WalkerOS.Consent,
          })
        : condition(event, undefined as never);
    } catch (err) {
      return onConditionError(err, key);
    }
    // Promise.resolve adopts a foreign thenable, so a `then` that throws
    // still reaches the handler; a native promise passes through as is.
    return isThenable(result)
      ? Promise.resolve(result).then(Boolean, (err: unknown) =>
          onConditionError(err, key),
        )
      : Boolean(result);
  };

  const candidates = getMappingCandidates(event.name, mapping);
  const tryFrom = (
    from: number,
    start: number,
  ): WalkerOS.PromiseOrValue<Mapping.Result> => {
    for (let c = from; c < candidates.length; c++) {
      const { key, rules } = candidates[c];
      const list = isArray(rules) ? rules : [rules];
      for (let index = c === from ? start : 0; index < list.length; index++) {
        const rule = list[index];
        const matched = matchesRule(rule, key);
        // Only an async condition costs an await.
        if (typeof matched !== 'boolean')
          return matched.then(
            (ok): WalkerOS.PromiseOrValue<Mapping.Result> =>
              ok
                ? { eventMapping: rule, mappingKey: key }
                : tryFrom(c, index + 1),
          );
        if (matched) return { eventMapping: rule, mappingKey: key };
      }
    }
    return { eventMapping: undefined, mappingKey: '' };
  };
  return tryFrom(0, 0);
}

/**
 * Gets a value from a mapping.
 *
 * @param value The source to resolve the mapping against, usually an event.
 * @param data The mapping data: a key path, a value config, or a list of them.
 * @param context The collector (required), plus an optional event and consent.
 * @returns The mapped value, or undefined when the value is undefined.
 */
export async function getMappingValue(
  value: WalkerOS.DeepPartialEvent | unknown | undefined,
  data: Mapping.Data = {},
  context: Mapping.ValueContext,
): Promise<WalkerOS.Property | undefined> {
  return valueAt(value, data, context);
}

/**
 * `getMappingValue` with the matched rule's mapping key, so a value that
 * fails is reported with the rule it belongs to.
 */
async function valueAt(
  value: WalkerOS.DeepPartialEvent | unknown | undefined,
  data: Mapping.Data,
  context: Mapping.ValueContext,
  trace?: ValueTrace,
): Promise<WalkerOS.Property | undefined> {
  if (!isDefined(value)) return;

  // The type requires context and collector. The optional chaining lets an
  // untyped caller without them reach the guard in resolveMappingValue.
  // A mapping root stands for its event, so its gates read that event's own
  // consent, never the collector state another user's grant changed.
  const rootEvent =
    isMappingRoot(value) && isObject(value.event) ? value.event : undefined;

  // Resolve consent in priority order: value.consent > context.consent > root event consent > collector.consent
  const consent =
    ((isObject(value) && value.consent) as WalkerOS.Consent) ||
    context?.consent ||
    rootEvent?.consent ||
    context?.collector?.consent;

  // Resolve event: explicit context.event wins; else the root's event; else infer from value when it is an event-shaped object.
  const event = (context?.event ??
    rootEvent ??
    (isObject(value) ? value : {})) as WalkerOS.DeepPartialEvent;

  return resolveMappingValue(
    value,
    data,
    { ...context, consent, event },
    trace,
  );
}

/**
 * Whether a data mapping is set: config `data`, the rule's `data`, or a
 * non-empty `include`, the rule's over the config's.
 */
function hasDataMapping(config: Mapping.Config, rule?: Mapping.Rule): boolean {
  const include = rule?.include ?? config.include;
  return Boolean(config.data || rule?.data || (include && include.length > 0));
}

/** A destination's push context, or a batch entry merged with it. */
export interface MappedDataContext {
  config: Mapping.Config;
  rule?: Mapping.Rule;
  data?: unknown;
  collector?: Collector.Instance;
  logger: Logger.Instance;
  id: string;
}

/**
 * What an event writer writes: the event when no data mapping is set (`set`
 * false), else the data the collector produced for it. A set mapping that
 * resolved to nothing (`undefined`, `null`, an object without keys) returns
 * no `data`, so nothing is written, never the whole event. With `object`, a
 * value that is not an object is reported (`not-sent`) and returned as no
 * `data` too.
 */
export function mappedData(
  context: MappedDataContext,
  options: { object: true },
): { set: boolean; data?: WalkerOS.AnyObject<WalkerOS.Property> };
export function mappedData(context: MappedDataContext): {
  set: boolean;
  data?: WalkerOS.Property;
};
export function mappedData(
  { config, rule, data, collector, logger, id }: MappedDataContext,
  options?: { object: true },
): { set: boolean; data?: unknown } {
  if (!hasDataMapping(config, rule)) return { set: false };
  if (data === undefined || data === null) return { set: true };
  if (isObject(data))
    return Object.keys(data).length ? { set: true, data } : { set: true };
  if (options?.object) {
    reportCause(
      collector,
      logger,
      { step: `destination.${id}`, code: 'not-sent' },
      'Mapped data is not an object and is not sent',
      { type: isArray(data) ? 'array' : typeof data },
    );
    return { set: true };
  }
  return { set: true, data };
}

/**
 * The event an event writer writes when no data mapping is set (`mappedData`
 * gave `set` false): a copy without the rule's `remove` paths, since `remove`
 * strips the written payload and always wins. The event itself stays as is.
 */
export function withoutRemoved(
  event: WalkerOS.Event,
  rule?: Mapping.Rule,
): WalkerOS.Event {
  let written = event;
  for (const path of rule?.remove ?? []) written = deleteByPath(written, path);
  return written;
}

/**
 * Processes an event through mapping configuration.
 *
 * This is the unified mapping logic used by both sources and destinations.
 * It applies transformations in this order:
 * 1. Config-level policy (shapes the event)
 * 2. The rule: the given one, or matched here (sources, transformers)
 * 3. Event-level policy - modifies the event based on specific mapping rule
 * 4. Data transformation - creates context data
 * 5. Ignore check and name override
 *
 * Sources can pass partial events, destinations pass full events.
 * getMappingValue works with both partial and full events.
 *
 * @param event - The event to process (can be partial or full, will be mutated by policies)
 * @param config - Mapping configuration (mapping, data, policy, consent)
 * @param collector - Collector instance for context
 * @param resolved - The rule a destination selected as the event entered it; `{}` means no rule. Without it the rule is matched here.
 * @returns Object with transformed event, data, mapping rule, and ignore flag
 */
export async function processEventMapping<
  T extends WalkerOS.DeepPartialEvent | WalkerOS.Event,
>(
  event: T,
  config: Mapping.Config,
  collector: Collector.Instance,
  resolved?: Mapping.Result,
): Promise<{
  event: T;
  data?: WalkerOS.Property;
  mapping?: Mapping.Rule;
  mappingKey?: string;
  ignore: boolean;
  silent: boolean;
}> {
  // Step 1: Apply config-level policy (modifies event)
  if (config.policy) {
    await Promise.all(
      Object.entries(config.policy).map(async ([key, mapping]) => {
        const value = await getMappingValue(event, mapping, {
          collector,
          event,
        });
        event = setByPath(event, key, value);
      }),
    );
  }

  // Step 2: the rule. A destination passes the rule it selected as the event
  // entered it (`{}`: no rule); every other caller selects here, once.
  const { eventMapping, mappingKey } =
    resolved !== undefined
      ? resolved
      : await getMappingEvent(event, config.mapping, collector);

  // A value that fails is reported with the rule it belongs to.
  const trace: ValueTrace | undefined = mappingKey ? { mappingKey } : undefined;

  // Step 2.5: Apply event-level policy (modifies event)
  if (eventMapping?.policy) {
    await Promise.all(
      Object.entries(eventMapping.policy).map(async ([key, mapping]) => {
        const value = await valueAt(
          event,
          mapping,
          { collector, event },
          trace,
        );
        event = setByPath(event, key, value);
      }),
    );
  }

  // Step 3: Transform global data. Data is produced only when a data mapping
  // is set, the predicate `mappedData` reads, so the two never disagree.
  const withData = hasDataMapping(config, eventMapping);
  let data =
    withData && config.data
      ? await valueAt(event, config.data, { collector, event }, trace)
      : undefined;

  const silent = Boolean(eventMapping?.silent);

  if (eventMapping) {
    // Check if event should be ignored
    if (eventMapping.ignore) {
      return {
        event,
        data,
        mapping: eventMapping,
        mappingKey,
        ignore: true,
        silent,
      };
    }

    // Override event name if specified
    if (eventMapping.name) event.name = eventMapping.name;
  }

  if (withData) {
    // Transform event-specific data
    if (eventMapping?.data) {
      const dataEvent = await valueAt(
        event,
        eventMapping.data,
        { collector, event },
        trace,
      );
      if (isObject(data) && isObject(dataEvent)) {
        // Only merge objects; an object at the same key merges one level
        // deep, the rule's keys winning, so config data keys are not lost
        const merged = assign(data, dataEvent);
        for (const [key, value] of Object.entries(dataEvent)) {
          if (isObject(data[key]) && isObject(value))
            merged[key] = { ...data[key], ...value };
        }
        data = merged;
      } else {
        data = dataEvent;
      }
    }

    // Include: flatten event sections into data. Rule-level replaces config-level.
    const effectiveInclude = eventMapping?.include ?? config.include;
    if (effectiveInclude && effectiveInclude.length > 0) {
      const includeData = flattenIncludeSections(event, effectiveInclude);
      if (Object.keys(includeData).length > 0) {
        // Include is the bottom layer - data wins on key conflict.
        data = isObject(data)
          ? (assign(
              includeData,
              data as Record<string, unknown>,
            ) as unknown as WalkerOS.Property)
          : (data ?? (includeData as unknown as WalkerOS.Property));
      }
    }

    // Output layer: strip removed paths from the produced data. Applied last,
    // after include, so remove always wins. Rooted at the produced payload.
    if (eventMapping?.remove && isObject(data)) {
      for (const path of eventMapping.remove) {
        data = deleteByPath(data, path);
      }
    }
  }

  return {
    event,
    data,
    mapping: eventMapping,
    mappingKey,
    ignore: false,
    silent,
  };
}
