import type { WalkerOS } from './types';
import {
  isArguments,
  isArray,
  isBoolean,
  isDefined,
  isFunction,
  isNumber,
  isObject,
  isString,
} from './is';

/**
 * Checks if a value is a valid property type.
 *
 * @param value The value to check.
 * @returns True if the value is a valid property type, false otherwise.
 */
export function isPropertyType(value: unknown): value is WalkerOS.PropertyType {
  return (
    isBoolean(value) ||
    isString(value) ||
    isNumber(value) ||
    value === null ||
    !isDefined(value) ||
    (isArray(value) && value.every(isPropertyType)) ||
    (isObject(value) && Object.values(value).every(isPropertyType))
  );
}

/**
 * The mapping's rule: a property type that neither is nor contains `null`.
 * A `null` counts as no value there, so a fallback applies.
 */
function isMappableValue(value: unknown): value is WalkerOS.PropertyType {
  return (
    isBoolean(value) ||
    isString(value) ||
    isNumber(value) ||
    !isDefined(value) ||
    (isArray(value) && value.every(isMappableValue)) ||
    (isObject(value) && Object.values(value).every(isMappableValue))
  );
}

/**
 * Far below the depth at which writing a batch as JSON runs out of stack, which
 * would cost every event in it.
 */
const MAX_DEPTH = 100;

/**
 * An object that took more values than this is remembered: one that others
 * share is then not walked again. Smaller ones cost less than remembering them.
 */
const REMEMBER_FROM = 100;

/**
 * More values than 1 MB of JSON can hold. Each read of a lazy link can make a
 * new object, so a walk may have no end.
 */
const MAX_VALUES = 1_000_000;

/**
 * Copies a value with only what an event can hold. Strings, booleans, finite
 * numbers and `null` stay. Plain objects, lists, `arguments` and an element's
 * `dataset` are copied, a `Date` becomes its timestamp, and any other object
 * with a `toJSON` (a `URL`, a decimal) arrives as what that answers.
 *
 * Left out is everything else: functions, `undefined`, symbols, host objects,
 * an invalid `Date`, a `__proto__` key, a key whose getter throws, what lies
 * deeper than 100 levels, and each object or list that can reach itself, with
 * all it holds. So is a value in it that holds more than 1,000,000 values. A
 * list closes an empty place and keeps the place of what it loses as
 * `undefined`. An object met twice stays twice. Never throws.
 *
 * @param value The value to filter.
 * @param dense Lists also close the places of what they lose.
 * @returns The filtered value or undefined.
 */
export function filterValues(
  value: unknown,
  dense = false,
): WalkerOS.Property | undefined {
  // The objects being walked, the outermost first.
  const path: object[] = [];
  // The place in `path` that what was just walked leads back to.
  let back = Infinity;
  // Each part of a cycle, left out wherever it is met, with the object further
  // out it leads back to.
  const leads = new Map<object, object | undefined>();
  // What became of larger objects: one that others share is walked once, not
  // once for each way to it, since the ways can double with every level. Its
  // copy fits wherever its levels do. One that MAX_DEPTH cut takes Infinity of
  // them and fits only at the level it was at.
  const seen = new Map<
    object,
    { copy?: WalkerOS.Property; levels: number; at: number }[]
  >();
  // The deepest level of what was just walked, Infinity when MAX_DEPTH cut it.
  let deepest = 0;
  let walked = 0;

  const walk = (value: unknown): WalkerOS.Property | undefined => {
    // Each value of a field has the limit to itself and costs only itself.
    if (path.length === 1) walked = 0;
    if (++walked > MAX_VALUES) return undefined;
    if (
      isString(value) ||
      isBoolean(value) ||
      (isNumber(value) && Number.isFinite(value)) ||
      value === null
    )
      return value;
    if (typeof value !== 'object') return undefined;

    let outer: object = value;
    for (let next = leads.get(value); next; next = leads.get(next))
      outer = next;
    const place = path.indexOf(outer);
    if (place >= 0) {
      back = Math.min(back, place);
      return undefined;
    }
    if (leads.has(value)) return undefined;
    const level = path.length;
    if (level === MAX_DEPTH) {
      deepest = Infinity;
      return undefined;
    }
    const known = seen.get(value) || [];
    const kept = known.find(
      ({ levels, at }) => level + levels <= MAX_DEPTH || level === at,
    );
    if (kept) {
      deepest = Math.max(deepest, level + kept.levels);
      return kept.copy;
    }

    const before = back;
    const deeper = deepest;
    const from = walked;
    back = Infinity;
    deepest = level + 1;
    path.push(value);
    let copy: WalkerOS.Property | undefined;
    try {
      copy = copyOf(value);
    } catch {
      // It costs only itself.
    }
    path.pop();
    if (level && walked > MAX_VALUES) {
      // It was not read to the end: links back can be missing, and nobody
      // needs the copies of its parts.
      copy = undefined;
      leads.clear();
      seen.clear();
    } else if (back <= level) {
      copy = undefined;
      leads.set(value, path[back]);
    } else if (walked - from > REMEMBER_FROM)
      seen.set(value, [...known, { copy, levels: deepest - level, at: level }]);
    deepest = Math.max(deeper, deepest);
    back = Math.min(before, back);
    return copy;
  };

  const copyOf = (value: object): WalkerOS.Property | undefined => {
    const read = (key: string | number) => {
      try {
        return walk(Reflect.get(value, key));
      } catch {
        return undefined;
      }
    };

    if (isArray<unknown>(value) || isArguments(value)) {
      // Made at its size: a list that grows keeps room for more.
      const list = new Array(value.length);
      let size = 0;
      for (let i = 0; i < list.length; i++)
        if (i in value) list[size++] = read(i);
      list.length = size;
      return dense ? list.filter(isDefined) : list;
    }
    const type = Object.prototype.toString.call(value);
    if (type === '[object Date]')
      return walk(Date.prototype.getTime.call(value));
    if (type === '[object Object]' || type === '[object DOMStringMap]') {
      const record: { [key: string]: WalkerOS.Property } = {};
      for (const key of Object.keys(value)) {
        const item = key === '__proto__' ? undefined : read(key);
        if (item !== undefined) record[key] = item;
      }
      return record;
    }
    // Asked last: an object with fields of its own arrives as these.
    if ('toJSON' in value && isFunction(value.toJSON))
      return walk(value.toJSON());
    return undefined;
  };

  return walk(value);
}

/**
 * Casts a value to a valid property type for the mapping. A value that is or
 * contains `null` casts to undefined, so a mapping fallback applies.
 *
 * @param value The value to cast.
 * @returns The casted value or undefined.
 */
export function castToProperty(value: unknown): WalkerOS.Property | undefined {
  return isMappableValue(value) ? value : undefined;
}
