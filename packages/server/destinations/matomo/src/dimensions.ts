import type { Collector, WalkerOS } from '@walkeros/core';
import type { CustomDimensions, Hit } from './types';
import { getMappingValue } from '@walkeros/core';
import { asText } from './items';

const DIMENSION_ID = /^\d+$/;

/**
 * Destination and rule dimensions resolved against the event, the rule's
 * winning per key, rendered as dimension<id> in ascending id order. A value
 * that resolves to nothing is not sent; an object or a list goes as its JSON
 * text, named in `warned`.
 */
export async function resolveDimensions(input: {
  destination?: CustomDimensions;
  rule?: CustomDimensions;
  event: WalkerOS.Event;
  collector: Collector.Instance;
}): Promise<{ params: Hit; warned: string[] }> {
  const { destination, rule, event, collector } = input;
  const values = new Map<string, string>();
  const warned: string[] = [];

  for (const [id, mapping] of Object.entries({ ...destination, ...rule })) {
    if (!DIMENSION_ID.test(id)) continue;
    const sent = asText(await getMappingValue(event, mapping, { collector }));
    if (sent === undefined) continue;
    if (sent.json) warned.push(`customDimensions.${id}`);
    values.set(id, sent.text);
  }

  const params = [...values.entries()]
    .sort(([a], [b]) => Number(a) - Number(b))
    .map(([id, value]): [string, string] => [`dimension${id}`, value]);
  return { params, warned };
}
