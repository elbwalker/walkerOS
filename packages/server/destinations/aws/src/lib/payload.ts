import type { Mapping, WalkerOS } from '@walkeros/core';
import { withoutRemoved } from '@walkeros/core';

/**
 * What one record or message carries: the event without the rule's `remove`
 * paths when no data mapping is set, else the mapped data, whatever its type.
 */
export function toPayload(
  event: WalkerOS.Event,
  mapped: { set: boolean; data?: unknown },
  rule?: Mapping.Rule,
): unknown {
  return mapped.set ? mapped.data : withoutRemoved(event, rule);
}
