import type { Normalizer } from '@walkeros/server-core';
import { normalizePhone } from '@walkeros/server-core';

// Google's formatting rules, https://developers.google.com/data-manager/api/devguides/concepts/formatting
// The guide decides; where it names no rule (the name prefixes and
// suffixes), Google's Node UserDataFormatter does. Each normalizer returns
// undefined for a blank value and for one Google cannot match, so nothing
// is guessed and the caller can say why a value was not sent.

const GMAIL_DOMAINS = ['gmail.com', 'googlemail.com'];

const GIVEN_PREFIX = /^(?:mr|mrs|ms|dr)\.(?:\s|$)/;
const FAMILY_SUFFIXES =
  'jr\\.?|sr\\.?|2nd|3rd|ii|iii|iv|v|vi|cpa|dc|dds|vm|jd|md|phd';
const TRAILING_SUFFIX = new RegExp(`(?:,\\s*|\\s+)(?:${FAMILY_SUFFIXES})$`);
const ONLY_SUFFIX = new RegExp(`^(?:${FAMILY_SUFFIXES})$`);

/**
 * Lowercase without any whitespace, exactly one @ with both sides set. For
 * gmail.com and googlemail.com the local part loses its dots and its +alias.
 */
export function normalizeEmail(value: string): string | undefined {
  const parts = value.replace(/\s/g, '').toLowerCase().split('@');
  if (parts.length !== 2) return undefined;
  const [address, domain] = parts;
  const local = GMAIL_DOMAINS.includes(domain)
    ? address.split('+')[0].replace(/\./g, '')
    : address;
  return local && domain ? `${local}@${domain}` : undefined;
}

/** Lowercase, without one leading Mr., Mrs., Ms. or Dr. followed by a space. */
export function normalizeGivenName(value: string): string | undefined {
  const name = value.trim().toLowerCase().replace(GIVEN_PREFIX, '').trim();
  return name || undefined;
}

/**
 * Lowercase, without trailing suffixes such as Jr. or PhD after a comma or a
 * space. A name that is only a suffix is not sent.
 */
export function normalizeFamilyName(value: string): string | undefined {
  let name = value.trim().toLowerCase();
  while (TRAILING_SUFFIX.test(name))
    name = name.replace(TRAILING_SUFFIX, '').trim();
  return name && !ONLY_SUFFIX.test(name) ? name : undefined;
}

/** Two letters of ISO-3166-1 alpha-2, uppercase; never hashed. */
export function normalizeRegionCode(value: string): string | undefined {
  const code = value.trim().toUpperCase();
  return /^[A-Z]{2}$/.test(code) ? code : undefined;
}

/** Trimmed; never hashed. */
export function normalizePostalCode(value: string): string | undefined {
  return value.trim() || undefined;
}

// The mapped keys Google requires hashed, with its rules. '' is a value
// Google cannot match: the shared helper leaves it out.
export const normalizers = {
  email: (value) => normalizeEmail(value) ?? '',
  phone: (value) => normalizePhone(value) ?? '',
  firstName: (value) => normalizeGivenName(value) ?? '',
  lastName: (value) => normalizeFamilyName(value) ?? '',
} satisfies Record<string, Normalizer>;

export type HashKey = keyof typeof normalizers;
