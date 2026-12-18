import { resolvePointer } from '../resolvePointer';

describe('resolvePointer', () => {
  it('decodes pointers per RFC 6901', () => {
    const doc = { 'a/b': { 'c~d': ['x', 'y'] } };
    expect(resolvePointer(doc, '')).toBe(doc);
    expect(resolvePointer(doc, '/a~1b/c~0d/1')).toBe('y');
    expect(resolvePointer(doc, '/a~1b/c~0d/01')).toBeUndefined();
    expect(resolvePointer(doc, '/missing')).toBeUndefined();
    expect(resolvePointer(doc, 'a')).toBeUndefined();
  });
});
