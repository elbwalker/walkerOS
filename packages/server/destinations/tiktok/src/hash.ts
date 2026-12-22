import type { HashedUserData, Normalizer } from '@walkeros/server-core';
import type { UserData } from './types';
import { hashUserData, phoneE164 } from '@walkeros/server-core';

const trimLower: Normalizer = (value) => value.trim().toLowerCase();

// The user keys TikTok requires SHA-256 hashed, with the normalization it
// documents before hashing:
// https://business-api.tiktok.com/portal/docs?id=1771101151059969
export const normalizers = {
  email: trimLower,
  phone: phoneE164,
  external_id: (value) => value.trim(),
  first_name: trimLower,
  last_name: trimLower,
  zip_code: (value) => value.toLowerCase().replace(/\s/g, ''),
} satisfies Record<string, Normalizer>;

/** The user keys TikTok takes unhashed, sent as mapped. */
export const clear = [
  'ip',
  'user_agent',
  'ttclid',
  'ttp',
  'locale',
  'city',
  'state',
  'country',
] as const;

/** The user_data keys TikTok takes; `phone_number` is mapped as `phone`. */
export const userDataKeys = [
  ...Object.keys(normalizers),
  'phone_number',
  ...clear,
];

/** `phone_number` is accepted as a key for `phone`, the key TikTok takes. */
const phoneKey = (key: string) => (key === 'phone_number' ? 'phone' : key);

/** The keys doNotHash takes: the hashed keys and `phone_number`. */
export const doNotHashKeys = [...Object.keys(normalizers), 'phone_number'];

export type HashKey = keyof typeof normalizers | 'phone_number';

export type UserDataKey = HashKey | (typeof clear)[number];

/**
 * Hashes the user data the way TikTok requires, with `phone_number` sent as
 * `phone`. A mapped `phone` wins over `phone_number`, and `phone_number` in
 * doNotHash applies to `phone`. A key outside TikTok's table is left out and
 * returned in unknown.
 */
export function hashUser(
  userData: UserData,
  doNotHash: readonly HashKey[] = [],
): Promise<HashedUserData> {
  const { phone_number, ...user } = userData;
  return hashUserData(
    { ...user, phone: user.phone ?? phone_number },
    normalizers,
    doNotHash.map(phoneKey),
    [],
    clear,
  );
}
