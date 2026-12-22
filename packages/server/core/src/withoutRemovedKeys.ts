import type { Mapping } from '@walkeros/core';
import { deleteByPath, isObject } from '@walkeros/core';

/**
 * Values a step fills in itself, such as its user data setting or the client
 * IP, without what the rule's `remove` names: the collector applies `remove`
 * to the mapped data only, and it always wins. With `parent`, the values stand
 * under that key of the mapped data: `user_data.em` removes `em`, `user_data`
 * all of them. Mapped data under its own key needs no second pass, which would
 * take one more item out of a list.
 */
export function withoutRemovedKeys(
  values: object,
  rule: Pick<Mapping.Rule, 'remove'> | undefined,
  parent?: string,
): Record<string, unknown> {
  let kept: Record<string, unknown> =
    parent === undefined ? { ...values } : { [parent]: values };
  for (const path of rule?.remove ?? []) kept = deleteByPath(kept, path);
  if (parent === undefined) return kept;
  const left = kept[parent];
  return isObject(left) ? left : {};
}
