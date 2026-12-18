import type { Normalizer } from '@walkeros/server-core';
import { phoneE164 } from '@walkeros/server-core';

/**
 * Microsoft-specific email normalization:
 * - Trim whitespace
 * - Lowercase
 * - Split at `@`
 * - Remove dots from the user portion
 * - Strip `+alias` suffix from the user portion
 * - Rejoin
 */
function normalizeEmail(value: string): string {
  const trimmed = value.trim().toLowerCase();
  const atIndex = trimmed.lastIndexOf('@');
  if (atIndex < 0) return trimmed;

  const user = trimmed.slice(0, atIndex);
  const domain = trimmed.slice(atIndex + 1);

  const aliasIndex = user.indexOf('+');
  const beforeAlias = aliasIndex < 0 ? user : user.slice(0, aliasIndex);
  const normalizedUser = beforeAlias.replace(/\./g, '');

  return `${normalizedUser}@${domain}`;
}

/**
 * The userData keys Microsoft requires hashed, with its normalization: the
 * email as above, the phone in E.164.
 * https://learn.microsoft.com/en-us/advertising/guides/uet-conversion-api-integration
 */
export const normalizers = {
  em: normalizeEmail,
  ph: phoneE164,
} satisfies Record<string, Normalizer>;

/** The userData keys Microsoft takes unhashed, sent as mapped. */
export const clear = [
  'msclkid',
  'anonymousId',
  'externalId',
  'clientUserAgent',
  'clientIpAddress',
  'idfa',
  'gaid',
] as const;

/** Every userData key Microsoft takes; any other key is left out. */
export const userDataKeys = [...Object.keys(normalizers), ...clear];

export type HashKey = keyof typeof normalizers;

export type UserDataKey = HashKey | (typeof clear)[number];

/** Microsoft takes one em and one ph, never a list. */
export const oneValue: HashKey[] = ['em', 'ph'];
