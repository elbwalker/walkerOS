import type { Normalizer } from '@walkeros/server-core';
import { phoneDigits } from '@walkeros/server-core';

const asMapped: Normalizer = (value) => value;

const trimLower: Normalizer = (value) => value.trim().toLowerCase();

const digits: Normalizer = (value) => value.replace(/\D/g, '');

// The user_data keys Pinterest requires hashed, with the normalization its
// parameter table documents before hashing; external_id and hashed_maids are
// hashed as mapped:
// https://raw.githubusercontent.com/pinterest/api-description/main/v5/openapi.yaml
export const normalizers = {
  em: trimLower,
  ph: phoneDigits,
  fn: trimLower,
  ln: trimLower,
  db: digits,
  ge: (value) => trimLower(value).charAt(0),
  ct: (value) => value.toLowerCase().replace(/[\p{P}\s]/gu, ''),
  st: trimLower,
  zp: digits,
  country: trimLower,
  external_id: asMapped,
  hashed_maids: asMapped,
} satisfies Record<string, Normalizer>;

/** The user_data keys Pinterest takes unhashed, sent as mapped. */
export const clear = [
  'client_ip_address',
  'client_user_agent',
  'click_id',
  'partner_id',
  'customer_type',
] as const;

/** Every user_data key Pinterest takes; any other key is left out. */
export const userDataKeys = [...Object.keys(normalizers), ...clear];

export type HashKey = keyof typeof normalizers;

export type UserDataKey = HashKey | (typeof clear)[number];
