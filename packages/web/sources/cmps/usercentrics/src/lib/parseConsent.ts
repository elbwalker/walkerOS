import type { WalkerOS } from '@walkeros/core';
import type { UsercentricsEventDetail, Settings } from '../types';

/**
 * Merge an incoming consent signal into the accumulating state using strict
 * AND semantics: absent key initialises from the incoming value; present key
 * becomes `true` only if both existing and incoming are `true`. Any single
 * `false` anywhere in the merge chain revokes consent for that key.
 *
 * This matches the consent rule of thumb: any deny signal denies. Permissive
 * (OR) and "last-wins" semantics are both unsafe for a privacy primitive.
 */
function mergeConsent(
  state: WalkerOS.Consent,
  key: string,
  value: boolean,
): void {
  state[key] = state[key] === undefined ? value : Boolean(state[key]) && value;
}

/**
 * Look a category up in categoryMap case-insensitively; a category without an
 * entry keeps its own name.
 */
function mapCategory(settings: Settings, category: string): string {
  const map = settings.categoryMap ?? {};
  const lower = category.toLowerCase();
  const key = Object.keys(map).find((entry) => entry.toLowerCase() === lower);
  return key === undefined ? category : map[key];
}

/**
 * Parse consent from Usercentrics event detail: each category in ucCategory,
 * mapped through categoryMap. Categories are the only keys the source
 * publishes.
 *
 * Strict AND: if multiple source categories map to the same target group,
 * the target is `true` only when ALL contributing sources are `true`.
 */
export function parseConsent(
  detail: UsercentricsEventDetail,
  settings: Settings,
): WalkerOS.Consent {
  const state: WalkerOS.Consent = {};
  Object.entries(detail.ucCategory ?? {}).forEach(([category, value]) => {
    mergeConsent(state, mapCategory(settings, category), value);
  });
  return state;
}
