import type { Normalizer } from '@walkeros/server-core';
import { phoneDigits } from '@walkeros/server-core';

// Lowercase, without whitespace and ASCII punctuation; other characters stay.
const name: Normalizer = (value) =>
  value.toLowerCase().replace(/[\s\x21-\x2f\x3a-\x40\x5b-\x60\x7b-\x7e]/g, '');

// Digits with the country calling code, without the +; a national number, or
// one that is not 8 to 15 digits, cannot match and is left out.
const phone: Normalizer = Object.assign(
  (value: string) => {
    const digits = phoneDigits(value);
    return /^\d{8,15}$/.test(digits) ? digits : '';
  },
  { leftOut: `${phoneDigits.leftOut}, or not 8 to 15 digits` },
);

/**
 * The mapped keys OpenAI requires hashed, with OpenAI's normalization:
 * https://developers.openai.com/ads/conversions-api#send-user-data
 */
export const normalizers = {
  email: (value) => value.trim().toLowerCase(),
  phone,
  external_id: (value) => value.trim(),
  first_name: name,
  last_name: name,
} satisfies Record<string, Normalizer>;

export type HashKey = keyof typeof normalizers;

export const hashKeys = Object.keys(normalizers).filter((key): key is HashKey =>
  Object.hasOwn(normalizers, key),
);

/** The user field OpenAI takes each hashed key's digests in. */
export const hashedFields = {
  email: 'emails_sha256',
  phone: 'phone_numbers_sha256',
  external_id: 'external_ids_sha256',
  first_name: 'first_names_sha256',
  last_name: 'last_names_sha256',
} as const satisfies Record<HashKey, string>;
