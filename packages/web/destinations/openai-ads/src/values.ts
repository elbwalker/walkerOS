import { isString } from '@walkeros/core';

/** What a push reports: names of mapped keys with the reason, never a value. */
export interface Report {
  /** Left out: the pixel has no place for it. */
  leftOut: string[];
  /** Sent as mapped, though OpenAI's script drops the whole event for it. */
  refused: string[];
  /** Sent as mapped, though OpenAI documents another effect. */
  warned: string[];
}

export const isEmpty = (value: unknown): boolean =>
  value === undefined || value === null || value === '';

/** Text, or a number as text, without spaces around it. */
export function text(value: unknown): string | undefined {
  if (typeof value === 'number' && Number.isFinite(value)) return String(value);
  return isString(value) && value.trim() ? value.trim() : undefined;
}

/** The mapped value in the form the script takes; one it does not take is left out. */
export function take<T>(
  { leftOut }: Report,
  key: string,
  value: unknown,
  parse: (value: unknown) => T | undefined,
  reason: string,
): T | undefined {
  if (isEmpty(value)) return undefined;
  const taken = parse(value);
  if (taken === undefined) leftOut.push(`${key} (${reason})`);
  return taken;
}

/** Without the keys that have no value: the script refuses an unknown key even then. */
export function defined<T extends object>(value: T): Partial<T> {
  const copy: Partial<T> = { ...value };
  for (const key in copy) if (copy[key] === undefined) delete copy[key];
  return copy;
}
