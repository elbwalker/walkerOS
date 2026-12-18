import { isArray } from '@walkeros/core';
import { getHashServer } from './getHashServer';

/** Brings a value into the form a vendor hashes, such as a lowercase email. */
export interface Normalizer {
  (value: string): string;
  /** Why a value it normalizes to '' is left out, for the not-sent line. */
  leftOut?: string;
}

export interface HashedUserData {
  /** The user data to send. */
  userData: Record<string, unknown>;
  /**
   * Keys with a value left out, each with its reason, for the caller to
   * report: like 'fn (a list under a key that takes one value)' or
   * 'em (nothing left after normalizing)'. Key names and reasons, never values.
   */
  dropped: string[];
  /** Keys in neither table when clear is given: left out, for the caller to report. */
  unknown: string[];
}

/**
 * Hashes the user data keys a vendor requires hashed. Under a key with a
 * normalizer, an undefined, null or '' value is left out; unless the key is
 * listed in doNotHash, the value is normalized and SHA-256 hashed, a list item
 * by item. A doNotHash value, and every value under a key without a
 * normalizer, is sent as mapped. Left out and returned in dropped: a value or
 * list item that normalizes to '' (with the normalizer's leftOut reason), and
 * a list under a key in oneValue, which the vendor takes as one value. With clear, the vendor's keys sent unhashed,
 * the table is closed: a key in neither the normalizers nor clear is left out
 * and returned in unknown.
 */
export async function hashUserData(
  userData: object,
  normalizers: Readonly<Record<string, Normalizer>>,
  doNotHash: readonly string[] = [],
  oneValue: readonly string[] = [],
  clear?: readonly string[],
): Promise<HashedUserData> {
  const dropped: string[] = [];
  const unknown: string[] = [];
  const entries = await Promise.all(
    Object.entries(userData).map(
      async ([key, value]: [string, unknown]): Promise<[string, unknown]> => {
        if (clear && !Object.hasOwn(normalizers, key) && !clear.includes(key)) {
          unknown.push(key);
          return [key, undefined];
        }
        if (isArray(value) && oneValue.includes(key)) {
          dropped.push(`${key} (a list under a key that takes one value)`);
          return [key, undefined];
        }
        if (!Object.hasOwn(normalizers, key)) return [key, value];
        if (isEmpty(value)) return [key, undefined];
        if (doNotHash.includes(key)) return [key, value];
        const normalize = normalizers[key];
        const normalized = (isArray(value) ? value : [value])
          .filter((item) => !isEmpty(item))
          .map((item) => normalize(String(item)));
        if (normalized.includes(''))
          dropped.push(
            `${key} (${normalize.leftOut ?? 'nothing left after normalizing'})`,
          );
        const hashed = await Promise.all(
          normalized.filter(Boolean).map((item) => getHashServer(item)),
        );
        if (!isArray(value)) return [key, hashed[0]];
        return [key, hashed.length ? hashed : undefined];
      },
    ),
  );

  return {
    userData: Object.fromEntries(
      entries.filter(([, value]) => value !== undefined),
    ),
    dropped,
    unknown,
  };
}

function isEmpty(value: unknown): boolean {
  return value === undefined || value === null || value === '';
}

/**
 * The one not-sent line for what hashUserData left out, or undefined when it
 * left out nothing. One line per push: the cause log keeps one line per step
 * and code, so a second line would be swallowed.
 */
export function leftOutMessage(
  vendor: string,
  { unknown, dropped }: Pick<HashedUserData, 'unknown' | 'dropped'>,
): string | undefined {
  const parts: string[] = [];
  if (unknown.length)
    parts.push(`keys dropped, not in its key table: ${unknown.join(', ')}`);
  if (dropped.length) parts.push(`values left out: ${dropped.join(', ')}`);
  return parts.length ? `${vendor} user data ${parts.join('; ')}` : undefined;
}
