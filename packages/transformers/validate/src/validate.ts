import type { Flow, Ingest, ValidateEvents, WalkerOS } from '@walkeros/core';
import { isObject } from '@walkeros/core';
import * as cfworker from '@cfworker/json-schema';
import type { ContractSource, ValidateResult, ValidationIssue } from './types';
import { eventFormatSchema } from './event-format.schema';

/**
 * Module-level Validator cache keyed by the compact JSON of the schema.
 *
 * A plain Map (not WeakMap): schemas are re-cloned per flow load, so identical
 * structures arrive as distinct object references. Keying on serialized content
 * lets repeated pushes within and across loads share one compiled interpreter.
 * Bounded by count and by an estimate of the heap each compiled validator holds,
 * so a long-lived process validating many distinct schemas keeps a fixed
 * ceiling; the least recently used leaves first.
 */
const validatorCache = new Map<
  string,
  { validator: cfworker.Validator; charge: number }
>();
const CACHE_MAX_ENTRIES = 1000;
const CACHE_MAX_CHARGE = 8 * 1024 * 1024;
// Heap one lookup entry holds beyond its URI text (measured: 27 to 157 bytes).
const SUBSCHEMA_CHARGE = 256;
let cachedCharge = 0;

/**
 * Estimates the heap a compiled validator holds, one byte per character: the
 * key and its parsed copy, plus each lookup entry and absolute reference that
 * cfworker's dereference creates, walked as it walks. Stops past `limit`.
 */
function chargeOf(
  key: string,
  schema: Record<string, unknown>,
  limit: number,
): number {
  let charge = 2 * key.length;
  // Iterative, as nesting depth is input: [subschema, base URI, pointer
  // length, its $id already handled].
  const stack: Array<[unknown, string, number, boolean?]> = [
    [schema, cfworker.initialBaseURI.href, 0],
  ];
  // The engine resolves a subschema's references at its first visit only.
  const refsResolved = new WeakSet<object>();
  for (let item = stack.pop(); item && charge <= limit; item = stack.pop()) {
    const [node, parentBase, pointer, idHandled] = item;
    if (typeof node === 'boolean') {
      charge += parentBase.length + pointer + 1 + SUBSCHEMA_CHARGE;
      continue;
    }
    if (!isObject(node)) continue;
    let base = parentBase;
    const id = node.$id || node.id;
    if (id && !idHandled) {
      const url = new URL(String(id), base);
      if (url.hash.length > 1) {
        charge += url.href.length + SUBSCHEMA_CHARGE;
      } else {
        url.hash = '';
        if (pointer === 0) base = url.href;
        else {
          // The engine registers this subtree under its own base first, then
          // goes on with this visit: the re-walk pops before the rest.
          stack.push([node, base, pointer, true], [node, base, 0]);
          continue;
        }
      }
    }
    charge += base.length + (pointer ? pointer + 1 : 0) + SUBSCHEMA_CHARGE;
    if (!refsResolved.has(node)) {
      refsResolved.add(node);
      for (const ref of [node.$ref, node.$recursiveRef])
        if (ref) charge += new URL(String(ref), base).href.length;
    }
    if (node.$anchor)
      charge +=
        new URL(`#${String(node.$anchor)}`, base).href.length +
        SUBSCHEMA_CHARGE;
    for (const [name, sub] of Object.entries(node)) {
      if (cfworker.ignoredKeyword[name]) continue;
      const at = pointer + 1 + cfworker.encodePointer(name).length;
      if (Array.isArray(sub)) {
        if (cfworker.schemaArrayKeyword[name])
          sub.forEach((entry, i) =>
            stack.push([entry, base, at + 1 + String(i).length]),
          );
      } else if (cfworker.schemaMapKeyword[name]) {
        if (isObject(sub))
          for (const [subName, entry] of Object.entries(sub))
            stack.push([
              entry,
              base,
              at + 1 + cfworker.encodePointer(subName).length,
            ]);
      } else {
        stack.push([sub, base, at]);
      }
    }
  }
  return charge;
}

export function getValidator(
  schema: Record<string, unknown>,
): cfworker.Validator {
  const key = JSON.stringify(schema);
  const cached = validatorCache.get(key);
  if (cached) {
    // Map keeps insertion order: re-inserting a hit makes it the newest.
    validatorCache.delete(key);
    validatorCache.set(key, cached);
    return cached.validator;
  }
  // cfworker dereferences $ref by annotating each subschema in place
  // (e.g. __absolute_uri__). Parse a fresh mutable copy from the cache key so a
  // frozen input (the generated eventFormatSchema) stays untouched.
  const mutable = JSON.parse(key) as Record<string, unknown>;
  // Pin draft 2020-12 (the contract authoring draft).
  const validator = new cfworker.Validator(mutable, '2020-12');
  let charge = Infinity;
  try {
    charge = chargeOf(key, mutable, CACHE_MAX_CHARGE);
  } catch {
    // A failed estimate never changes a verdict: the validator is not kept.
  }
  if (charge > CACHE_MAX_CHARGE) return validator;
  validatorCache.set(key, { validator, charge });
  cachedCharge += charge;
  for (const [oldest, entry] of validatorCache) {
    if (
      validatorCache.size <= CACHE_MAX_ENTRIES &&
      cachedCharge <= CACHE_MAX_CHARGE
    )
      break;
    validatorCache.delete(oldest);
    cachedCharge -= entry.charge;
  }
  return validator;
}

function isContractRule(source: ContractSource): source is Flow.ContractRule {
  if (typeof source !== 'object' || source === null) return false;
  const hasEvents =
    'events' in source &&
    typeof source.events === 'object' &&
    source.events !== null;
  return hasEvents || 'schema' in source;
}

/**
 * Selects the entity-action schema with the documented wildcard fallback:
 * entity.action → entity.* → *.action → *.*.
 */
function selectEventSchema(
  events: ValidateEvents,
  entity: string,
  action: string,
): Record<string, unknown> | undefined {
  return (
    events[entity]?.[action] ??
    events[entity]?.['*'] ??
    events['*']?.[action] ??
    events['*']?.['*']
  );
}

/** Collects every JSON Schema that applies to this event. */
function collectSchemas(
  event: WalkerOS.DeepPartialEvent,
  opts: { contracts?: ContractSource[]; format?: boolean },
): Record<string, unknown>[] {
  const schemas: Record<string, unknown>[] = [];

  if (opts.format) schemas.push(eventFormatSchema);

  for (const source of opts.contracts ?? []) {
    if (isContractRule(source)) {
      const entity = typeof event.entity === 'string' ? event.entity : '';
      const action = typeof event.action === 'string' ? event.action : '';
      const selected = selectEventSchema(source.events ?? {}, entity, action);
      if (selected) schemas.push(selected);
      if (source.schema) schemas.push(source.schema);
    } else {
      // Inline whole-event JSON Schema.
      schemas.push(source);
    }
  }

  return schemas;
}

/**
 * JSON Schema validates JSON, and an `undefined` member is not JSON: the
 * engine throws on it. Drop own keys holding `undefined` and turn `undefined`
 * array items into `null`, as JSON serialisation does, so positions stay.
 * Returns the input itself when nothing changed.
 */
function toJsonInstance(value: unknown): unknown {
  if (Array.isArray(value)) {
    let changed = false;
    const next = value.map((item) => {
      const json = item === undefined ? null : toJsonInstance(item);
      if (json !== item) changed = true;
      return json;
    });
    return changed ? next : value;
  }
  if (typeof value !== 'object' || value === null) return value;
  let changed = false;
  const next: Record<string, unknown> = {};
  for (const [key, item] of Object.entries(value)) {
    if (item === undefined) {
      changed = true;
      continue;
    }
    const json = toJsonInstance(item);
    if (json !== item) changed = true;
    next[key] = json;
  }
  return changed ? next : value;
}

/**
 * The validation verdict authority. Runs the event through every applicable
 * JSON Schema (AND semantics) and aggregates all @cfworker errors.
 *
 * No matching constraint (empty schema set) means no opinion: isValid is true.
 * Never throws: a schema the engine cannot compile or apply becomes an issue,
 * and its message is also returned as `engineError`.
 */
export function validateEventAgainstContract(
  event: WalkerOS.DeepPartialEvent,
  _ingest: Ingest | undefined,
  opts: { contracts?: ContractSource[]; format?: boolean },
): ValidateResult {
  const schemas = collectSchemas(event, opts);
  const instance = toJsonInstance(event);

  const errors: ValidationIssue[] = [];
  let engineError: string | undefined;
  schemas.forEach((schema, index) => {
    try {
      const result = getValidator(schema).validate(instance);
      if (result.valid) return;
      for (const unit of result.errors) {
        errors.push({
          path: unit.instanceLocation,
          message: unit.error,
          level: 'error',
        });
      }
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      engineError ??= message;
      errors.push({
        path: `schema[${index}]`,
        message: `Validation engine failed: ${message}`,
        level: 'error',
      });
    }
  });

  return engineError === undefined
    ? { isValid: errors.length === 0, errors }
    : { isValid: false, errors, engineError };
}
