import type { TagTreeRow } from '@walkeros/explorer/design/components';
import { htmlTokens } from '@walkeros/explorer/design/components';
import type { WalkerOS } from '@walkeros/core';
import { getTriggerActions } from '@walkeros/web-source-browser';
import type { AttributeNode, ResolvedProperty } from '../types';

const GLOBALS_DETAIL = 'Added to every event on this page.';
const CONTEXT_DETAIL = 'Added to all events triggered within.';

/** A property's value as text; an object reads as its JSON. */
const text = (value: WalkerOS.Property | undefined): string =>
  typeof value === 'object' ? JSON.stringify(value) : String(value);

const isEmpty = (value: WalkerOS.Property): boolean =>
  value === '' ||
  value === null ||
  (typeof value === 'object' && Object.keys(value).length === 0);

const pair = (key: string, value: WalkerOS.Property | undefined): string =>
  `${key}: ${text(value)}`;

/**
 * The skeleton as TagTree's rows: the page's globals, then each entity with its
 * data, actions and context, and the entities inside it.
 */
export function skeletonRows(
  nodes: readonly AttributeNode[],
  globals: readonly ResolvedProperty[],
): TagTreeRow[] {
  const rows: TagTreeRow[] = [];

  const add = (node: AttributeNode, depth: number, id: string): void => {
    const { entity = '', action, context, properties = [] } = node.attributes;
    rows.push({
      id,
      kind: 'entity',
      depth,
      label: entity,
      markup: node.htmlMarkup?.split('\n').map(htmlTokens),
    });
    properties
      .filter(({ value }) => !isEmpty(value))
      .forEach(({ key, value, origin }) =>
        rows.push({
          id: `${id}/data/${key}`,
          kind: 'data',
          depth: depth + 1,
          label: key,
          value: text(value),
          note: origin === 'data' ? undefined : origin,
        }),
      );
    Object.values(getTriggerActions(action ?? ''))
      .flat()
      .forEach(({ trigger, triggerParams, action: name }, at) =>
        rows.push({
          id: `${id}/action/${at}`,
          kind: 'action',
          depth: depth + 1,
          label: `${trigger}${triggerParams ? `(${triggerParams})` : ''} → ${name}`,
          event: `${entity} ${name}`,
        }),
      );
    if (context)
      rows.push({
        id: `${id}/context`,
        kind: 'context',
        depth: depth + 1,
        label: Object.entries(context)
          .map(([key, value]) => pair(key, value))
          .join(', '),
        detail: CONTEXT_DETAIL,
      });
    node.children.forEach((child, at) => add(child, depth + 1, `${id}/${at}`));
  };

  if (globals.length > 0)
    rows.push({
      id: 'globals',
      kind: 'globals',
      depth: 0,
      label: globals.map(({ key, value }) => pair(key, value)).join(', '),
      detail: GLOBALS_DETAIL,
    });
  nodes.forEach((node, at) => add(node, globals.length > 0 ? 1 : 0, `${at}`));
  return rows;
}
