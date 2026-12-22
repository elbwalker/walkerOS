// Shared mapping utilities for all Google tools
import type { WalkerOS, Collector, Mapping } from '@walkeros/core';
import {
  getMappingValue,
  assign,
  deleteByPath,
  isObject,
} from '@walkeros/core';
import type { BaseSettings } from '../types';

/**
 * Coerce a parameter name into GA4's charset. Runs of illegal characters
 * collapse into a single underscore; already-legal underscores are left alone.
 *
 * Scope is deliberately narrow. GA4's docs also demand a leading letter and a
 * 40-character cap, but its real ingestion is more permissive than its docs,
 * so enforcing those here would risk renaming a parameter that reports today
 * to fix a failure never observed. Only the charset rewrite is applied, and
 * only because a hyphen in a parameter name is a failure seen in production.
 *
 * Case is preserved: uppercase is legal and GA4 names are case-sensitive.
 */
export function normalizeParamName(name: string): string {
  return name.replace(/[^a-zA-Z0-9_]+/g, '_');
}

/**
 * The collector's data (config `data`, the rule's `data`, `include` and the
 * rule's `remove`) as handed over, the tool's own data laid over it, and the
 * rule's `remove` applied last so it also holds over the tool's data.
 */
export async function getData(
  event: WalkerOS.Event,
  data: WalkerOS.AnyObject | undefined,
  rule: Mapping.Rule | undefined,
  toolSettings: BaseSettings | undefined,
  collector: Collector.Instance,
): Promise<WalkerOS.AnyObject> {
  const toolData = toolSettings?.data
    ? await getMappingValue(event, toolSettings.data, { collector, event })
    : undefined;

  let merged = assign(data ?? {}, isObject(toolData) ? toolData : {});
  for (const path of rule?.remove ?? []) merged = deleteByPath(merged, path);
  return merged;
}
