import { Buffer } from 'buffer';
import { z } from '../schemas';
import { toSerializable } from '../toSerializable';

describe('toSerializable', () => {
  // Primitives
  it('passes through strings', () => {
    expect(toSerializable('hello')).toBe('hello');
  });

  it('passes through numbers', () => {
    expect(toSerializable(42)).toBe(42);
    expect(toSerializable(0)).toBe(0);
    expect(toSerializable(-1.5)).toBe(-1.5);
  });

  it('passes through booleans', () => {
    expect(toSerializable(true)).toBe(true);
    expect(toSerializable(false)).toBe(false);
  });

  it('passes through null', () => {
    expect(toSerializable(null)).toBeNull();
  });

  it('passes through undefined', () => {
    expect(toSerializable(undefined)).toBeUndefined();
  });

  // Functions
  it('converts functions to $code objects', () => {
    const fn = () => 'test';
    expect(toSerializable(fn)).toEqual({ $code: fn.toString() });
  });

  it('converts named functions to $code objects', () => {
    function myFunc(a: number, b: number) {
      return a + b;
    }
    expect(toSerializable(myFunc)).toEqual({
      $code: expect.stringContaining('myFunc'),
    });
  });

  // Zod schema instances (objects with _def.typeName starting with 'Zod')
  it('should filter out Zod schema instances', () => {
    const zodSchema = {
      parse: (val: unknown) => val,
      safeParse: (val: unknown) => ({ success: true, data: val }),
      _def: { typeName: 'ZodObject' },
    };
    expect(toSerializable(zodSchema)).toBeUndefined();
  });

  it('filters out other Zod types', () => {
    const zodString = { parse: () => {}, _def: { typeName: 'ZodString' } };
    expect(toSerializable(zodString)).toBeUndefined();
  });

  it('filters out Zod 4 instances (have _zod property)', () => {
    // Zod 4 instances have _zod but no _def.typeName
    const zod4Schema = {
      parse: () => {},
      safeParse: () => {},
      _def: { type: 'object', shape: {} },
      _zod: { def: {}, constr: {}, traits: new Set(), bag: {} },
    };
    expect(toSerializable(zod4Schema)).toBeUndefined();
  });

  it('filters out a real Zod schema', () => {
    expect(toSerializable(z.object({ url: z.string() }))).toBeUndefined();
  });

  it('filters out Zod 4 instances from nested objects', () => {
    const obj = {
      settings: { type: 'object', properties: { url: { type: 'string' } } },
      SettingsSchema: {
        parse: () => {},
        _zod: { def: {}, constr: {} },
      },
      MappingSchema: {
        parse: () => {},
        _def: { type: 'object' },
        _zod: { def: {} },
      },
    };
    const result = toSerializable(obj);
    expect(result).toEqual({
      settings: { type: 'object', properties: { url: { type: 'string' } } },
    });
    expect(result).not.toHaveProperty('SettingsSchema');
    expect(result).not.toHaveProperty('MappingSchema');
  });

  it('should NOT filter out non-Zod objects that have a .parse method', () => {
    const csvParser = {
      parse: (str: string) => str.split(','),
      data: [1, 2, 3],
    };
    expect(toSerializable(csvParser)).toEqual({
      data: [1, 2, 3],
      parse: { $code: csvParser.parse.toString() },
    });
  });

  // Plain objects
  it('passes through plain objects', () => {
    const obj = { a: 1, b: 'two', c: true };
    expect(toSerializable(obj)).toEqual({ a: 1, b: 'two', c: true });
  });

  it('handles nested objects', () => {
    const obj = { outer: { inner: { value: 42 } } };
    expect(toSerializable(obj)).toEqual({ outer: { inner: { value: 42 } } });
  });

  it('strips Zod instances from nested objects', () => {
    const obj = {
      settings: { type: 'object', properties: {} },
      SettingsSchema: { parse: () => {}, _def: { typeName: 'ZodObject' } },
    };
    const result = toSerializable(obj);
    expect(result).toEqual({
      settings: { type: 'object', properties: {} },
    });
    expect(result).not.toHaveProperty('SettingsSchema');
  });

  it('converts nested functions to $code', () => {
    const noop = () => {};
    const obj = {
      name: 'test',
      handler: noop,
      nested: { callback: noop },
    };
    expect(toSerializable(obj)).toEqual({
      name: 'test',
      handler: { $code: noop.toString() },
      nested: { callback: { $code: noop.toString() } },
    });
  });

  // Arrays
  it('passes through arrays of primitives', () => {
    expect(toSerializable([1, 2, 3])).toEqual([1, 2, 3]);
  });

  it('replaces Zod instances in arrays with undefined (preserves indices)', () => {
    const arr = [
      { name: 'keep' },
      { parse: () => {}, _def: { typeName: 'ZodString' } },
      { name: 'also keep' },
    ];
    const result = toSerializable(arr);
    expect(result).toEqual([
      { name: 'keep' },
      undefined,
      { name: 'also keep' },
    ]);
    expect(result).toHaveLength(3);
  });

  it('converts functions inside arrays', () => {
    const fn = () => 'test';
    expect(toSerializable([1, fn, 'three'])).toEqual([
      1,
      { $code: fn.toString() },
      'three',
    ]);
  });

  it('handles nested arrays', () => {
    const nested = [
      [1, 2],
      [3, 4],
    ];
    expect(toSerializable(nested)).toEqual(nested);
  });

  // Complex/realistic scenario
  it('handles a realistic dev module export structure', () => {
    const noop = () => Promise.resolve({ ok: true });
    const devExports = {
      env: {
        init: { sendServer: undefined },
        standard: { sendServer: noop },
      },
      events: {
        pageView: { event: 'page view', data: { title: 'Home' } },
      },
    };

    // sendServer undefined is stripped (key omitted), the function becomes
    // $code and plain data passes through
    expect(toSerializable(devExports)).toEqual({
      env: {
        init: {},
        standard: {
          sendServer: { $code: expect.stringContaining('Promise.resolve') },
        },
      },
      events: {
        pageView: { event: 'page view', data: { title: 'Home' } },
      },
    });
  });

  // JSON roundtrip safety
  it('produces JSON-safe output', () => {
    const fn = (a: number) => a * 2;
    const input = {
      name: 'test',
      handler: fn,
      zodSchema: { parse: () => {}, _def: { typeName: 'ZodObject' } },
      data: [1, 'two', { nested: true }],
    };

    const parsed: unknown = JSON.parse(JSON.stringify(toSerializable(input)));

    expect(parsed).toEqual({
      name: 'test',
      handler: { $code: expect.stringContaining('a * 2') },
      data: [1, 'two', { nested: true }],
    });
  });

  it('writes a Date as its ISO string, as JSON publishes it', () => {
    expect(toSerializable({ at: new Date(0) })).toEqual({
      at: '1970-01-01T00:00:00.000Z',
    });
  });

  it('writes a value with its own toJSON as that returns, as JSON publishes it', () => {
    expect(toSerializable({ data: Buffer.from('ab') })).toEqual({
      data: { type: 'Buffer', data: [97, 98] },
    });
  });

  // Edge cases
  it('handles empty objects', () => {
    expect(toSerializable({})).toEqual({});
  });

  it('handles empty arrays', () => {
    expect(toSerializable([])).toEqual([]);
  });

  it('does not treat objects with non-function .parse as Zod', () => {
    const obj = { parse: 'not a function', value: 42 };
    expect(toSerializable(obj)).toEqual({ parse: 'not a function', value: 42 });
  });
});
