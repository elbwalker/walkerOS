import type { Normalizer } from '@walkeros/server-core';

// The user_data key Criteo requires hashed, sent as id.email
export const normalizers = {
  email: (value) => value.toLowerCase().trim(),
} satisfies Record<string, Normalizer>;

/** The user_data keys Criteo takes unhashed, sent as mapped. */
export const clear = [
  'mapped_user_id',
  'retailer_visitor_id',
  'ip',
  'user_agent',
] as const;

/** Every user_data key Criteo takes; any other key is left out. */
export const userDataKeys = [...Object.keys(normalizers), ...clear];

export type HashKey = keyof typeof normalizers;

export type UserDataKey = HashKey | (typeof clear)[number];

/** Criteo takes one email, never a list. */
export const oneValue: HashKey[] = ['email'];
