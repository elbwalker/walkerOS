import type { Config, Settings, PartialConfig } from './types';
import { StepError } from '@walkeros/core';

export function getConfig(partialConfig: PartialConfig = {}): Config {
  const settings: Partial<Settings> = partialConfig.settings || {};
  const { apiKey } = settings;

  if (!apiKey) {
    const missing = [...(apiKey ? [] : ['apiKey'])];
    throw new StepError(`Config settings ${missing.join(', ')} missing`, {
      code: 'config',
    });
  }

  const settingsConfig: Settings = {
    ...settings,
    apiKey,
    // Default identity resolution path. No external ID by default: Klaviyo
    // never merges a profile that has only one with the person's email profile
    email: settings.email ?? 'user.email',
    // Dedup key. Without one Klaviyo falls back to the event time truncated
    // to the second, which drops distinct events for a profile and metric
    // landing in the same second.
    uniqueId: settings.uniqueId ?? 'id',
  };

  return { ...partialConfig, settings: settingsConfig };
}
