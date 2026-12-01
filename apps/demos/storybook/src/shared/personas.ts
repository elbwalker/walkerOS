import type { WalkerOS } from '@walkeros/core';

export type PersonaKey = 'anonymous' | 'lisa' | 'sam' | 'nina';

/** What a switch to the persona does: log in to an account, or sign up. */
export type PersonaAuth = 'login' | 'signup';

/**
 * A demo user: a key for `?user=`, a name to show, the user it tags and
 * whether switching to it logs in or signs up. Ids are never all digits: a
 * tag value of digits arrives as a number, and `user.id` is a string.
 */
export interface Persona {
  key: PersonaKey;
  label: string;
  user?: WalkerOS.User;
  auth?: PersonaAuth;
}

const byKey: Record<PersonaKey, Persona> = {
  anonymous: { key: 'anonymous', label: 'Anonymous' },
  lisa: {
    key: 'lisa',
    label: 'Lisa Loyal',
    user: { id: 'lisa-loyal', email: 'lisa@example.com', segment: 'vip' },
    auth: 'login',
  },
  // No `segment` key on purpose: `segment:undefined` would arrive as the
  // string "undefined".
  sam: {
    key: 'sam',
    label: 'Sam Sales',
    user: { id: 'sam-sales', email: 'sam@example.com' },
    auth: 'login',
  },
  // A new account: choosing her signs up.
  nina: {
    key: 'nina',
    label: 'Nina New',
    user: { id: 'nina-new', email: 'nina@example.com' },
    auth: 'signup',
  },
};

export const personas: readonly Persona[] = Object.values(byKey);

export function personaFor(key: PersonaKey): Persona {
  return byKey[key];
}

export function isPersonaKey(value: unknown): value is PersonaKey {
  return personas.some((persona) => persona.key === value);
}

const param = 'user';
const authParam = 'auth';

/** The persona a page's `?user=` names; unknown or missing: anonymous. */
export function personaFromSearch(search: string): PersonaKey {
  const value = new URLSearchParams(search).get(param);
  return isPersonaKey(value) ? value : 'anonymous';
}

const toSearch = (params: URLSearchParams): string => {
  const query = params.toString();
  return query ? `?${query}` : '';
};

/**
 * The search for a persona: sets `?user=` and `auth=`, the login or signup the
 * load after the switch sends; drops both for anonymous; keeps the rest.
 */
export function searchForPersona(search: string, key: PersonaKey): string {
  const params = new URLSearchParams(search);
  const { auth } = personaFor(key);
  if (key === 'anonymous') params.delete(param);
  else params.set(param, key);
  if (auth) params.set(authParam, auth);
  else params.delete(authParam);
  return toSearch(params);
}

const isPersonaAuth = (value: unknown): value is PersonaAuth =>
  value === 'login' || value === 'signup';

/** The `auth=` a search carries, read once by the boot; unknown: none. */
export function authFromSearch(search: string): PersonaAuth | undefined {
  const value = new URLSearchParams(search).get(authParam);
  return isPersonaAuth(value) ? value : undefined;
}

/** The search without `auth=`, so a reload or a copied link never sends it again. */
export function searchWithoutAuth(search: string): string {
  const params = new URLSearchParams(search);
  params.delete(authParam);
  return toSearch(params);
}

/** The `data-elbuser` value: `key:value` pairs in the user's key order. */
export function userAttribute(user: WalkerOS.User): string {
  return Object.entries(user)
    .filter(([, value]) => value !== undefined)
    .map(([key, value]) => `${key}:${value}`)
    .join(';');
}
