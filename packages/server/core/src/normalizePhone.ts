import type { Normalizer } from './hashUserData';

/** E.164: a plus, a country code that never starts with 0, at most 15 digits. */
const E164 = /^\+[1-9]\d{1,14}$/;
const SEPARATORS = /[\s./-]/g;
/** + or 00 starts an international number, a single 0 a national one. */
const PREFIX = /^\(?(\+|00|0)?/;
/** "(0)" right after a country code is the trunk prefix, never dialled from abroad. */
const TRUNK = /^(\d{1,3})\(0\)/;
/** +1 (US, Canada): ten digits, the first 2 to 9. */
const NANP = /^1[2-9]\d{9}$/;

/**
 * E.164 from a phone number, or undefined when it is not sent. A number after
 * + or 00 is international; digits starting with 1 to 9 are taken to include
 * the country code, as Meta, Snapchat and Pinterest document. A number
 * starting with a single 0 is national and not sent: guessing its country
 * would match someone else, and so would a (0) anywhere but right after the
 * country code. A phone stored as a number is read as its digits.
 */
export function normalizePhone(value: string | number): string | undefined {
  const raw = String(value).trim();
  // Read before the separators go, so '0 0151 …' stays national.
  const prefix = PREFIX.exec(raw)?.[1] ?? '';
  if (prefix === '0') return undefined;
  const number = raw
    .replace(SEPARATORS, '')
    .replace(PREFIX, '')
    .replace(TRUNK, '$1');
  if (number.includes('(0)')) return undefined;
  const digits = number.replace(/[()]/g, '');
  // 00 then 1 is +1 only for a number of that plan: Australia's 0011 and
  // Korea's 001 are exit codes of their own.
  // shortcut: other exit codes still read as a country code (Brazil's 0041
  // as +41); upgrade to a table of exit codes when a vendor or user needs one.
  if (prefix === '00' && digits.startsWith('1') && !NANP.test(digits))
    return undefined;
  const phone = `+${digits}`;
  return E164.test(phone) ? phone : undefined;
}

/** Why normalizePhone leaves a phone out, for the not-sent line. */
const PHONE_LEFT_OUT = 'a national number without country code, or not E.164';

/** normalizePhone for hashUserData: E.164 with its +, '' when left out. */
export const phoneE164: Normalizer = Object.assign(
  (value: string) => normalizePhone(value) ?? '',
  { leftOut: PHONE_LEFT_OUT },
);

/** normalizePhone for hashUserData: the E.164 digits without +, '' when left out. */
export const phoneDigits: Normalizer = Object.assign(
  (value: string) => normalizePhone(value)?.slice(1) ?? '',
  { leftOut: PHONE_LEFT_OUT },
);
