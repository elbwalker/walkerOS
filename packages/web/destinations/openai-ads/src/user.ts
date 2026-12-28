import type { WalkerOS } from '@walkeros/core';
import type { UserData } from './types';
import type { Report } from './values';
import { getHashWeb } from '@walkeros/web-core';
import { defined, take, text } from './values';

// Lowercase, without whitespace and ASCII punctuation; other characters stay
const name = (value: string) =>
  value.toLowerCase().replace(/[\s\x21-\x2f\x3a-\x40\x5b-\x60\x7b-\x7e]/g, '');

/**
 * Digits with the country code, read as the server destination reads them.
 * A national number is left out: a guessed country would match someone else.
 */
function phone(value: string): string {
  const prefix = /^\(?(\+|00|0)?/.exec(value)?.[1];
  const number = value
    .replace(/[\s./-]/g, '')
    .replace(/^\(?(\+|00)?/, '')
    // A (0) right after the country code is not dialled from abroad
    .replace(/^(\d{1,3})\(0\)/, '$1');
  const digits = number.replace(/[()]/g, '');
  if (
    prefix === '0' ||
    number.includes('(0)') ||
    // 0011 and 001 are exit codes elsewhere: 1 after 00 needs a US number
    (prefix === '00' && /^1(?![2-9]\d{9}$)/.test(digits))
  )
    return '';
  return /^[1-9]\d{7,14}$/.test(digits) ? digits : '';
}

/** The keys OpenAI takes hashed, each with OpenAI's normalization. */
const HASHED = {
  email: ['email_sha256', (value: string) => value.toLowerCase()],
  phone: ['phone_number_sha256', phone],
  external_id: ['external_id_sha256', (value: string) => value],
  first_name: ['first_name_sha256', name],
  last_name: ['last_name_sha256', name],
} as const;

export type HashKey = keyof typeof HASHED;

const isHashKey = (key: string): key is HashKey =>
  Object.keys(HASHED).includes(key);

export const hashKeys = Object.keys(HASHED).filter(isHashKey);

const CLEAR = ['country', 'region', 'city', 'postal_code'] as const;

export const USER_KEYS: string[] = [...hashKeys, ...CLEAR];

const countryCode = (value: unknown) => {
  const code = text(value)?.toUpperCase();
  return code && /^[A-Z]{2}$/.test(code) ? code : undefined;
};

/** The mapped visitor in the form OpenAI's `init` takes it. */
export async function buildUser(
  mapped: WalkerOS.AnyObject,
  doNotHash: HashKey[] = [],
  report: Report,
): Promise<UserData> {
  const user: UserData = {};
  for (const key of hashKeys) {
    const value = take(report, key, mapped[key], text, 'not one text value');
    if (value === undefined) continue;
    const [field, normalize] = HASHED[key];
    if (doNotHash.includes(key)) {
      user[field] = value;
      continue;
    }
    const normalized = normalize(value);
    // Empty as well on a page without HTTPS, where a browser hashes nothing
    const digest = normalized && (await getHashWeb(normalized));
    if (digest) user[field] = digest;
    else
      report.leftOut.push(
        `${key} (${
          normalized
            ? 'this page cannot hash: it needs HTTPS'
            : key === 'phone'
              ? 'no country code, or not 8 to 15 digits'
              : 'nothing left after normalizing'
        })`,
      );
  }
  return defined({
    ...user,
    country: take(
      report,
      'country',
      mapped.country,
      countryCode,
      'not a two-letter code',
    ),
    region: take(report, 'region', mapped.region, text, 'not one text value'),
    city: take(report, 'city', mapped.city, text, 'not one text value'),
    postal_code: take(
      report,
      'postal_code',
      mapped.postal_code,
      text,
      'not one text value',
    ),
  });
}

const fields = (user: UserData) =>
  new Map<string, string>(Object.entries(user));

/**
 * What the pixel shall know of the visitor from now on, or undefined when it
 * knows it already. It keeps one visitor for all events and reads it only when
 * a request leaves, so the fields of an earlier event stay beside the new ones:
 * replacing them would take the email from a lead that still waits. A changed
 * value is another person, who starts anew.
 */
export function nextUser(
  known: UserData = {},
  user: UserData,
): UserData | undefined {
  const before = fields(known);
  const changes = [...fields(user)].filter(
    ([key, value]) => before.get(key) !== value,
  );
  if (!changes.length) return undefined;
  return changes.some(([key]) => before.has(key))
    ? user
    : { ...known, ...user };
}
