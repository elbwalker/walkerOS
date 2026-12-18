import type { Normalizer } from '@walkeros/server-core';
import { phoneE164 } from '@walkeros/server-core';

/**
 * Reddit's email canonicalization: trimmed and lowercased, then the `+alias`
 * and the dots removed from the part before the `@`.
 */
function normalizeEmail(value: string): string {
  const email = value.trim().toLowerCase();
  const at = email.lastIndexOf('@');
  if (at < 0) return email;

  const local = email.slice(0, at);
  const alias = local.indexOf('+');
  const user = (alias < 0 ? local : local.slice(0, alias)).replace(/\./g, '');
  return `${user}@${email.slice(at + 1)}`;
}

/**
 * Reddit's phone canonicalization: no extension, then E.164 by the shared
 * rule; a national number (a single leading 0) is left out.
 */
const normalizePhone: Normalizer = Object.assign(
  (value: string) => phoneE164(value.split(/ext|x|#/i)[0]),
  { leftOut: phoneE164.leftOut },
);

/**
 * The user keys Reddit hashes, with the canonical form Reddit documents
 * before hashing.
 * https://ads-api.reddit.com/docs/v3/guides/programs/capi/direct-integration
 */
export const normalizers = {
  email: normalizeEmail,
  external_id: (value) => value,
  ip_address: (value) => value,
  phone_number: normalizePhone,
  idfa: (value) => value.trim().toUpperCase(),
  aaid: (value) => value.trim().toLowerCase(),
} satisfies Record<string, Normalizer>;

export type HashKey = keyof typeof normalizers;

/** Reddit takes one value per user key, never a list. */
export const oneValue: HashKey[] = [
  'email',
  'external_id',
  'ip_address',
  'phone_number',
  'idfa',
  'aaid',
];

/** The user keys Reddit takes unhashed, sent as mapped. */
export const clear = [
  'user_agent',
  'uuid',
  'screen_dimensions',
  'opt_out',
  'data_processing_options',
] as const;

/** Every user key Reddit takes; any other key is left out. */
export const userDataKeys = [...Object.keys(normalizers), ...clear];

export type UserDataKey = HashKey | (typeof clear)[number];
