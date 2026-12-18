import type { Normalizer } from '@walkeros/server-core';
import { phoneDigits } from '@walkeros/server-core';

const asMapped: Normalizer = (value) => value;

const trimLower: Normalizer = (value) => value.trim().toLowerCase();

const name: Normalizer = (value) =>
  value.toLowerCase().replace(/\p{P}/gu, '').trim();

const place: Normalizer = (value) =>
  value.toLowerCase().replace(/[\p{P}\s]/gu, '');

/**
 * The user_data keys Snapchat requires hashed, with the normalization it
 * documents before hashing; db, ge and external_id are hashed as mapped.
 * https://developers.snap.com/api/marketing-api/Conversions-API/Parameters
 */
export const normalizers = {
  em: trimLower,
  ph: phoneDigits,
  fn: name,
  ln: name,
  db: asMapped,
  ge: asMapped,
  ct: place,
  st: place,
  zp: (value) => {
    const zip = trimLower(value);
    if (/^\d{5}[\s-]?\d{4}$/.test(zip)) return zip.slice(0, 5);
    return zip.replace(/[\s-]/g, '');
  },
  country: trimLower,
  external_id: asMapped,
} satisfies Record<string, Normalizer>;

/** The user_data keys Snapchat takes unhashed, sent as mapped. */
export const clear = [
  'client_ip_address',
  'client_user_agent',
  'sc_click_id',
  'sc_cookie1',
  'idfv',
  'madid',
  'subscription_id',
  'lead_id',
  'anon_id',
  'download_id',
  'partner_id',
] as const;

/** Every user_data key Snapchat takes; any other key is left out. */
export const userDataKeys = [...Object.keys(normalizers), ...clear];

export type HashKey = keyof typeof normalizers;

export type UserDataKey = HashKey | (typeof clear)[number];

/** Snapchat takes one external_id, never a list. */
export const oneValue: HashKey[] = ['external_id'];
