import type { Normalizer } from '@walkeros/server-core';

// The user data key LinkedIn requires hashed, sent as SHA256_EMAIL: lowercase,
// without any whitespace:
// https://learn.microsoft.com/en-us/linkedin/marketing/integrations/ads-reporting/conversions-api-schema
export const normalizers = {
  email: (value) => value.replace(/\s/g, '').toLowerCase(),
} satisfies Record<string, Normalizer>;

/** The user data keys LinkedIn takes unhashed, sent as mapped. */
export const clear = [
  'li_fat_id',
  'ip',
  'firstName',
  'lastName',
  'title',
  'companyName',
  'countryCode',
] as const;

/** Every user data key LinkedIn takes; any other key is left out. */
export const userDataKeys = [...Object.keys(normalizers), ...clear];

export type HashKey = keyof typeof normalizers;

export type UserDataKey = HashKey | (typeof clear)[number];

/** LinkedIn takes one email, never a list. */
export const oneValue: HashKey[] = ['email'];
