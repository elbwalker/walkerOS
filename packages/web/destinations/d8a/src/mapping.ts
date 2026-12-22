import type { Collector, Mapping, WalkerOS } from '@walkeros/core';
import {
  assign,
  deleteByPath,
  getMappingValue,
  isObject,
} from '@walkeros/core';
import type { Settings } from './types';

/**
 * The collector's data (config `data`, the rule's `data`, `include` and the
 * rule's `remove`) as handed over, `settings.data` laid over it, and the
 * rule's `remove` applied last so it also holds over `settings.data`.
 */
export async function getData(
  event: WalkerOS.Event,
  data: WalkerOS.AnyObject | undefined,
  rule: Mapping.Rule | undefined,
  settings: Partial<Settings> | undefined,
  collector: Collector.Instance,
): Promise<WalkerOS.AnyObject> {
  const settingsData = settings?.data
    ? await getMappingValue(event, settings.data, { collector, event })
    : undefined;

  let merged = assign(data ?? {}, isObject(settingsData) ? settingsData : {});
  for (const path of rule?.remove ?? []) merged = deleteByPath(merged, path);
  return merged;
}
