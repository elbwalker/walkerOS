import type { JsonValue } from '../data/flow-builder';

/** Longest value kept on one line, once it sits below the file's outer levels. */
const INLINE_MAX = 56;
const INLINE_FROM = 6;

/** `value` on one line, with a space inside braces. */
function inline(value: JsonValue): string {
  if (Array.isArray(value)) return `[${value.map(inline).join(', ')}]`;
  if (typeof value !== 'object' || value === null) return JSON.stringify(value);
  const fields = Object.entries(value).map(
    ([key, item]) => `${JSON.stringify(key)}: ${inline(item)}`,
  );
  return fields.length > 0 ? `{ ${fields.join(', ')} }` : '{}';
}

/** `value` as JSON the way a person writes a flow file: small objects stay on one line. */
export function formatJson(value: JsonValue, indent = ''): string {
  const flat = inline(value);
  if (
    typeof value !== 'object' ||
    value === null ||
    (flat.length <= INLINE_MAX && indent.length >= INLINE_FROM)
  )
    return flat;
  const inner = `${indent}  `;
  const [open, close, items] = Array.isArray(value)
    ? ['[', ']', value.map((item) => formatJson(item, inner))]
    : [
        '{',
        '}',
        Object.entries(value).map(
          ([key, item]) => `${JSON.stringify(key)}: ${formatJson(item, inner)}`,
        ),
      ];
  if (items.length === 0) return `${open}${close}`;
  return `${open}\n${items.map((item) => `${inner}${item}`).join(',\n')}\n${indent}${close}`;
}

/** The lines of `after` that `before` does not have, as `[from, to)`: one block, as an edit makes. */
export function changedLines(
  before: readonly string[],
  after: readonly string[],
): readonly [number, number] {
  let from = 0;
  while (
    from < after.length &&
    from < before.length &&
    after[from] === before[from]
  )
    from++;
  let same = 0;
  while (
    same < after.length - from &&
    same < before.length - from &&
    after[after.length - 1 - same] === before[before.length - 1 - same]
  )
    same++;
  return [from, after.length - same];
}
