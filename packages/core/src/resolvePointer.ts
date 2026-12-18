/**
 * Resolves an RFC 6901 JSON Pointer against a document: `~1` decodes to `/`
 * before `~0` decodes to `~`, array tokens must be canonical indices.
 * Returns undefined when any token is missing.
 */
export function resolvePointer(doc: unknown, pointer: string): unknown {
  if (pointer === '') return doc;
  if (!pointer.startsWith('/')) return undefined;
  let current: unknown = doc;
  for (const part of pointer.slice(1).split('/')) {
    const token = part.replace(/~1/g, '/').replace(/~0/g, '~');
    if (Array.isArray(current)) {
      if (!/^(0|[1-9]\d*)$/.test(token)) return undefined;
      current = current[Number(token)];
    } else if (
      typeof current === 'object' &&
      current !== null &&
      Object.prototype.hasOwnProperty.call(current, token)
    ) {
      current = Reflect.get(current, token);
    } else return undefined;
  }
  return current;
}
