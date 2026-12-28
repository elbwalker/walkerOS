import type { WalkerOS } from './types';
import { tryCatch } from './tryCatch';
import { castValue } from './castValue';
import { isArray, isObject } from './is';

/** The last place a request can name in a list. Each one before it is walked. */
const MAX_LIST_INDEX = 1000;

/** The place a key names in a list, or NaN: text and a larger number name none. */
function listIndex(key: string): number {
  const index = parseInt(key, 10);
  return index <= MAX_LIST_INDEX ? index : NaN;
}

/**
 * Converts a request string to a data object. The sender writes the keys: a
 * `__proto__` one is left out with its value, and a number too large for a
 * place in a list is the key of an object.
 *
 * @param parameter The request string to convert.
 * @returns The data object or undefined.
 */
export function requestToData(
  parameter: unknown,
): WalkerOS.AnyObject | undefined {
  const str = String(parameter);
  const queryString = str.split('?')[1] || str;

  return tryCatch(() => {
    const params = new URLSearchParams(queryString);
    const result: WalkerOS.AnyObject = {};
    // The empty places all lists of one request may hold together.
    let gaps = 10_000;

    params.forEach((value, key) => {
      const keys = key.split(/[[\]]+/).filter(Boolean);
      // It leads out of the result, to what every object inherits from.
      if (keys.includes('__proto__')) return;

      let current: unknown = result;

      keys.forEach((k, i) => {
        const isLast = i === keys.length - 1;

        if (isArray(current)) {
          const index = listIndex(k);
          if (index > current.length) gaps -= index - current.length;
          if (isNaN(index) || gaps < 0) {
            current = undefined; // No place in this list, so nothing to set.
          } else if (isLast) {
            (current as Array<unknown>)[index] = castValue(value);
          } else {
            (current as Array<unknown>)[index] =
              (current as Array<unknown>)[index] ||
              (isNaN(listIndex(keys[i + 1])) ? {} : []);
            current = (current as Array<unknown>)[index];
          }
        } else if (isObject(current)) {
          if (isLast) {
            (current as WalkerOS.AnyObject)[k] = castValue(value);
          } else {
            (current as WalkerOS.AnyObject)[k] =
              (current as WalkerOS.AnyObject)[k] ||
              (isNaN(listIndex(keys[i + 1])) ? {} : []);
            current = (current as WalkerOS.AnyObject)[k];
          }
        }
      });
    });

    return result;
  })();
}

/**
 * Converts a data object to a request string.
 *
 * @param data The data object to convert.
 * @returns The request string.
 */
export function requestToParameter(
  data: WalkerOS.AnyObject | WalkerOS.PropertyType,
): string {
  if (!data) return '';

  const params: string[] = [];
  const encode = encodeURIComponent;

  function addParam(key: string, value: unknown) {
    if (value === undefined || value === null) return;

    if (isArray(value)) {
      value.forEach((item, index) => addParam(`${key}[${index}]`, item));
    } else if (isObject(value)) {
      Object.entries(value).forEach(([subKey, subValue]) =>
        addParam(`${key}[${subKey}]`, subValue),
      );
    } else {
      params.push(`${encode(key)}=${encode(String(value))}`);
    }
  }

  if (typeof data === 'object') {
    Object.entries(data).forEach(([key, value]) => addParam(key, value));
  } else {
    return encode(data);
  }

  return params.join('&');
}
