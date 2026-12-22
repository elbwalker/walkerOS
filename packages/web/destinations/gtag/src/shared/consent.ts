import type { WalkerOS } from '@walkeros/core';
import {
  DEFAULT_CONSENT_MODE_MAPPING,
  consentModeParameters,
} from '@walkeros/transformer-ga4';
import type { ConsentMapping, Settings } from '../types';

// walkerOS consent groups -> gtag consent parameters
export const DEFAULT_CONSENT_MAPPING: ConsentMapping =
  DEFAULT_CONSENT_MODE_MAPPING;

const DEFAULT_WAIT_FOR_UPDATE = 500;

/** Resolve the active mapping, or undefined when consent mode is disabled. */
export function resolveConsentMapping(
  settings: Partial<Settings>,
): ConsentMapping | undefined {
  const { como = true } = settings;
  if (como === false) return undefined;
  return como === true ? DEFAULT_CONSENT_MAPPING : como;
}

/** Google's Consent Mode parameters, in the default mapping's order. */
const GOOGLE_PARAMETERS = consentModeParameters(DEFAULT_CONSENT_MAPPING);

/**
 * Google's parameters a custom `como` maps from no consent group: they stay
 * denied, since no consent command ever grants them.
 */
export function unmappedParameters(settings: Partial<Settings>): string[] {
  const mapping = resolveConsentMapping(settings);
  if (!mapping) return [];
  const mapped = consentModeParameters(mapping);
  return GOOGLE_PARAMETERS.filter((p) => !mapped.includes(p));
}

/**
 * Build the `consent default` object, or undefined when consent mode is
 * disabled: Google's four parameters denied whatever `como` maps, then the
 * mapping's others. Adds `wait_for_update` when `como_advanced` is truthy.
 */
export function buildDefaultConsent(
  settings: Partial<Settings>,
): Record<string, 'denied' | number> | undefined {
  const mapping = resolveConsentMapping(settings);
  if (!mapping) return undefined;

  const params = new Set([
    ...GOOGLE_PARAMETERS,
    ...consentModeParameters(mapping),
  ]);

  const result: Record<string, 'denied' | number> = {};
  params.forEach((p) => (result[p] = 'denied'));

  const { como_advanced } = settings;
  if (como_advanced)
    result.wait_for_update =
      typeof como_advanced === 'number'
        ? como_advanced
        : DEFAULT_WAIT_FOR_UPDATE;

  return result;
}

/**
 * Is consent genuinely in play, decided from the destination's OWN config only?
 * config.consent set (basic/gated) or como_advanced truthy (advanced). Never
 * reads collector state, and never config.require (consumed by the collector
 * before init runs).
 */
export function hasConsentSignal(
  configConsent: WalkerOS.Consent | undefined,
  settings: Partial<Settings>,
): boolean {
  if (configConsent && Object.keys(configConsent).length > 0) return true;
  return !!settings.como_advanced;
}
