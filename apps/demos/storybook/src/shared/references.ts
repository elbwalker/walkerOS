import { getId } from '@walkeros/core';

/**
 * A maker of references with one prefix: the reference for a key is the
 * prefix and a random id, made the first time and kept for the page load. The
 * prefix keeps it a string when it is tagged.
 */
export function references(prefix: string): (key: string) => string {
  const made = new Map<string, string>();
  return (key) => {
    const known = made.get(key);
    if (known) return known;
    const reference = `${prefix}${getId(8)}`;
    made.set(key, reference);
    return reference;
  };
}
