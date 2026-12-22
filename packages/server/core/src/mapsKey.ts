import { isArray, isObject } from '@walkeros/core';

/**
 * Whether a mapping names the key path in its `map`, one `map` per level; a
 * list names what any of its values names. A step leaves its own default out
 * for a key a mapping names, so a consent gate or condition there that drops
 * the value stays in force. A function or a path to a whole object names none.
 */
export function mapsKey(data: unknown, path: string[]): boolean {
  if (isArray(data)) return data.some((value) => mapsKey(value, path));
  const [key, ...rest] = path;
  if (!isObject(data) || !isObject(data.map) || !Object.hasOwn(data.map, key))
    return false;
  return rest.length === 0 || mapsKey(data.map[key], rest);
}
