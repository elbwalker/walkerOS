import type { Normalizer } from '@walkeros/server-core';
import { phoneDigits } from '@walkeros/server-core';
import { USER_DATA_KEYS } from './types';

const trimLower: Normalizer = (value) => value.trim().toLowerCase();

// The user_data keys Gravity hashes for storage, with the rules applied before
// hashing: "Before you hash, trim and lowercase emails, and keep only the
// digits of phone numbers."
// https://docs.trygravity.com/advertisers/server-conversions
// The phone follows the shared rule, in Gravity's digits form: a national
// number (a single leading 0) is left out, never sent without its country.
// Gravity states no rule for names, so fn and ln are trimmed and lowercased.
export const normalizers = {
  em: trimLower,
  ph: phoneDigits,
  fn: trimLower,
  ln: trimLower,
} satisfies Record<string, Normalizer>;

export type HashKey = keyof typeof normalizers;

/** The user_data keys Gravity takes unhashed, sent as mapped. */
export const clear = USER_DATA_KEYS.filter(
  (key) => !Object.hasOwn(normalizers, key),
);

/** Gravity takes one fn and one ln, never a list. */
export const oneValue: HashKey[] = ['fn', 'ln'];
