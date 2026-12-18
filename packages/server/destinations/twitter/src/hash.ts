import type { Normalizer } from '@walkeros/server-core';
import { phoneE164 } from '@walkeros/server-core';

// The user data keys X requires hashed, sent as hashed_email and
// hashed_phone_number, the phone in E.164:
// https://docs.x.com/x-ads-api/measurement/web-conversions
export const normalizers = {
  email: (value) => value.trim().toLowerCase(),
  phone: phoneE164,
} satisfies Record<string, Normalizer>;

/** The user data keys X takes unhashed, sent as mapped. */
export const clear = ['twclid', 'ip_address', 'user_agent'] as const;

/** Every user data key X takes; any other key is left out. */
export const userDataKeys = [...Object.keys(normalizers), ...clear];

export type HashKey = keyof typeof normalizers;

export type UserDataKey = HashKey | (typeof clear)[number];

/** X takes one email and one phone number, never a list. */
export const oneValue: HashKey[] = ['email', 'phone'];
