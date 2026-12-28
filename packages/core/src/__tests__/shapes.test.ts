import type { WalkerOS } from '../types';
import type { ShapeDigest, ShapeEntry } from '../shapes';
import {
  addEventShape,
  addShapeEntries,
  emptyShapes,
  SHAPE_BOUNDS,
  shapeEntries,
} from '../shapes';

function digestOf(...events: WalkerOS.DeepPartialEvent[]): ShapeDigest {
  const digest = emptyShapes();
  for (const event of events) addEventShape(digest, event);
  return digest;
}

function keys(count: number, prefix = 'k'): WalkerOS.Properties {
  return Object.fromEntries(
    Array.from({ length: count }, (_, i) => [`${prefix}${i}`, 1]),
  );
}

function countEntries(digest: ShapeDigest): number {
  return Object.values(digest.names)
    .flatMap((shape) => Object.values(shape.paths))
    .reduce(
      (sum, at) =>
        sum +
        1 +
        Object.keys(at.types).length +
        (at.overflow === undefined ? 0 : 1),
      0,
    );
}

describe('addEventShape', () => {
  it('counts events, presence and types per path', () => {
    expect(
      digestOf(
        { name: 'product view', data: { id: 'a', price: 1 } },
        { name: 'product view', data: { id: 2, price: 1.5, sale: undefined } },
        { name: 'product view', data: { id: null } },
      ),
    ).toEqual({
      events: 3,
      overflow: 0,
      names: {
        'product view': {
          events: 3,
          overflow: 0,
          paths: {
            data: { present: 3, types: { object: 3 } },
            'data.id': { present: 3, types: { string: 1, number: 1, null: 1 } },
            'data.price': { present: 2, types: { number: 2 } },
          },
        },
      },
    });
  });

  it('counts each type of mixed array items once per event', () => {
    const { paths } = digestOf({
      name: 'order complete',
      data: { tags: ['a', 'b', 1, 2, true] },
      context: { test: ['engagement', 0] },
      nested: [
        { entity: 'product', data: { id: 'a' } },
        { entity: 'product', data: { id: 'b' } },
      ],
    }).names['order complete'];

    expect(paths['data.tags.*']).toEqual({
      present: 1,
      types: { string: 1, number: 1, boolean: 1 },
    });
    expect(paths['context.test']).toEqual({ present: 1, types: { array: 1 } });
    expect(paths['context.test.*']).toEqual({
      present: 1,
      types: { string: 1, number: 1 },
    });
    expect(paths['nested.*.data.id']).toEqual({
      present: 1,
      types: { string: 1 },
    });
  });

  it.each([
    ['a dot', 'a.b'],
    ['a star', '*'],
    ['no character', ''],
    ['65 characters', 'k'.repeat(65)],
    ['a control character', 'a\u0000b'],
  ])('counts a key with %s as overflow of its parent', (_, key) => {
    const event = { name: 'page view', data: { id: 'a', [key]: 1 } };
    const { paths } = digestOf(event, event).names['page view'];

    expect(Object.keys(paths)).toEqual(['data', 'data.id']);
    expect(paths.data).toEqual({
      present: 2,
      types: { object: 2 },
      overflow: 2,
    });
  });

  it('keeps a key of 64 characters and one with a colon', () => {
    const long = 'k'.repeat(64);
    const { paths } = digestOf({
      name: 'page view',
      data: { [long]: 1, 'og:title': 'a' },
    }).names['page view'];

    expect(Object.keys(paths)).toEqual([
      'data',
      `data.${long}`,
      'data.og:title',
    ]);
  });

  it('keeps the first 100 children of a parent across events', () => {
    const digest = digestOf(
      { name: 'page view', data: keys(100) },
      {
        name: 'page view',
        data: { ...keys(100), extra: 1 },
        user: { id: 'u' },
      },
      { name: 'page view', data: { extra: 1, other: 1, k99: 1 } },
    );
    const { paths } = digest.names['page view'];

    expect(paths.data.overflow).toBe(2);
    expect(paths['data.extra']).toBeUndefined();
    expect(paths['data.k0'].present).toBe(2);
    expect(paths['data.k99'].present).toBe(3);
    expect(paths['user.id'].present).toBe(1);
  });

  it('keeps 100 children of a parent that come in over several events', () => {
    const { paths } = digestOf(
      { name: 'page view', data: keys(60, 'a') },
      { name: 'page view', data: keys(60, 'b') },
      { name: 'page view', data: keys(60, 'c') },
    ).names['page view'];

    expect(Object.keys(paths)).toHaveLength(101);
    expect(paths.data.overflow).toBe(2);
  });

  it('counts the 201st event name as overflow', () => {
    const digest = emptyShapes();
    for (let i = 0; i < 201; i++) addEventShape(digest, { name: `page v${i}` });
    addEventShape(digest, { name: 'page v0' });

    expect(Object.keys(digest.names)).toHaveLength(200);
    expect(digest.names['page v0'].events).toBe(2);
    expect(digest).toMatchObject({ events: 202, overflow: 1 });

    const copy: ShapeDigest = JSON.parse(JSON.stringify(digest));
    addEventShape(copy, { name: 'page v201' });
    expect(copy).toMatchObject({ events: 203, overflow: 2 });
  });

  it('counts an event without a usable name as overflow', () => {
    expect(
      digestOf(
        { data: { id: 1 } },
        { name: '' },
        { name: 'n'.repeat(65) },
        { name: 'page\nview' },
        JSON.parse('null'),
        {
          get name(): string {
            throw new Error('val-name');
          },
        },
      ),
    ).toEqual({ events: 6, overflow: 6, names: {} });
  });

  it.each<[string, WalkerOS.DeepPartialEvent]>([
    [
      'a getter',
      {
        name: 'page view',
        data: keys(100),
        get globals(): WalkerOS.Properties {
          throw new Error('val-getter');
        },
      },
    ],
    [
      'a proxy',
      {
        name: 'page view',
        data: keys(100),
        custom: new Proxy(
          {},
          {
            ownKeys() {
              throw new Error('val-proxy');
            },
          },
        ),
      },
    ],
  ])('counts an event %s makes unreadable as overflow only', (_, event) => {
    const digest = digestOf({ name: 'page view', data: { id: 1 } }, event);
    // The 100 keys it held would leave no room for this one.
    addEventShape(digest, { name: 'page view', data: { sku: 1 } });

    const once = { present: 1, types: { number: 1 } };
    expect(digest).toEqual({
      events: 3,
      overflow: 0,
      names: {
        'page view': {
          events: 3,
          overflow: 1,
          paths: {
            data: { present: 2, types: { object: 2 } },
            'data.id': once,
            'data.sku': once,
          },
        },
      },
    });
  });

  it('walks a list its own items hold once per path', () => {
    let reads = 0;
    const rows: WalkerOS.PropertyType[] = [];
    for (let i = 0; i < 10; i++)
      rows.push({
        rows,
        get id() {
          reads++;
          return i;
        },
      });
    const { paths } = digestOf({ name: 'page view', data: { rows } }).names[
      'page view'
    ];

    expect(paths['data.rows.*.rows.*.id']).toEqual({
      present: 1,
      types: { number: 1 },
    });
    // Each row at `data.rows.*` and at `data.rows.*.rows.*`.
    expect(reads).toBe(20);
  });

  it('counts an array item JSON cannot hold as null', () => {
    const list: WalkerOS.PropertyType[] = JSON.parse('[1,2]');
    delete list[1];
    const { paths } = digestOf({ name: 'page view', data: { list } }).names[
      'page view'
    ];

    expect(paths['data.list.*'].types).toEqual({ number: 1, null: 1 });
  });

  it('keeps depth 6, counted from the event, and counts depth 7 as overflow there', () => {
    const { paths } = digestOf({
      name: 'page view',
      data: { a: { b: { c: { d: { e: { f: 1, g: 2 }, h: 'x' } } } } },
    }).names['page view'];

    expect(paths['data.a.b.c.d.e']).toEqual({
      present: 1,
      types: { object: 1 },
      overflow: 1,
    });
    expect(paths['data.a.b.c.d.h']).toEqual({
      present: 1,
      types: { string: 1 },
    });
    expect(Object.keys(paths).some((path) => path.includes('.e.'))).toBe(false);
  });

  it('counts the 2,001st entry of a step in its name, across names', () => {
    // A section takes 2 entries and each of its keys 2: 606 per name, 1,818.
    const full = { data: keys(100), globals: keys(100), custom: keys(100) };
    const bounds = { ...SHAPE_BOUNDS, bytes: Infinity };
    const digest = emptyShapes();
    for (const name of ['a a', 'b b', 'c c'])
      addEventShape(digest, { name, ...full }, bounds);
    addEventShape(digest, { name: 'd d', data: keys(90) }, bounds);
    expect(countEntries(digest)).toBe(2000);
    expect(digest.names['d d'].overflow).toBe(0);

    for (const event of [
      { name: 'd d', data: { k0: 1, extra: 1, more: 1 } },
      { name: 'd d', data: { k0: 'a new type' } },
      { name: 'e e', data: { id: 1 } },
    ])
      addEventShape(digest, event, bounds);

    expect(countEntries(digest)).toBe(2000);
    expect(digest.names['d d']).toMatchObject({ events: 3, overflow: 2 });
    expect(digest.names['d d'].paths['data.k0']).toEqual({
      present: 3,
      types: { number: 2 },
    });
    expect(digest.names['e e']).toEqual({ events: 1, overflow: 1, paths: {} });
  });

  it.each([
    [2, 1, { present: 1, types: { object: 1 } }],
    [3, 1, { present: 1, types: { object: 1 }, overflow: 1 }],
    [4, 1, { present: 1, types: { object: 1 }, overflow: 1 }],
    [5, 0, { present: 1, types: { object: 1 }, overflow: 1 }],
  ])(
    'counts present and overflow slots as entries, with room for %i',
    (entries, overflow, data) => {
      const digest = emptyShapes();
      addEventShape(
        digest,
        { name: 'page view', data: { 'a.b': 1, 'c.d': 1, id: 'a' } },
        { ...SHAPE_BOUNDS, entries },
      );

      expect(digest.names['page view'].overflow).toBe(overflow);
      expect(digest.names['page view'].paths.data).toEqual(data);
    },
  );

  it('takes one entry for the overflow slot, however many events use it', () => {
    const digest = emptyShapes();
    for (let i = 0; i < 2; i++)
      addEventShape(
        digest,
        { name: 'page view', data: { 'a.b': 1 } },
        { ...SHAPE_BOUNDS, entries: 3 },
      );

    expect(digest.names['page view']).toMatchObject({
      overflow: 0,
      paths: { data: { overflow: 2 } },
    });
  });

  // Each row takes 300 bytes besides its texts: the one of the digest's
  // overflow, the two of `p v` with 3, those of `data` with 7, and those of the
  // key with 3 and its path.
  it.each([
    ['ASCII', 'id', 2140],
    ['a three-byte script', '価格', 2148],
    ['a character JSON escapes', 'a"b', 2144],
  ])('counts the bytes of the rows, with texts in %s', (_, key, bytes) => {
    const count = (
      room: number,
      between: (digest: ShapeDigest) => ShapeDigest,
    ): ShapeDigest => {
      const bounds = { ...SHAPE_BOUNDS, names: 1, bytes: room };
      const first = emptyShapes();
      addEventShape(first, { name: 'p v', data: {} }, bounds);
      const digest = between(first);
      addEventShape(digest, { name: 'p v', data: { [key]: 1 } }, bounds);
      return digest;
    };

    for (const between of [
      (digest: ShapeDigest) => digest,
      (digest: ShapeDigest) => JSON.parse(JSON.stringify(digest)),
    ]) {
      expect(countEntries(count(bytes, between))).toBe(4);
      expect(count(bytes, between).names['p v'].overflow).toBe(0);
      expect(countEntries(count(bytes - 1, between))).toBe(3);
      expect(count(bytes - 1, between).names['p v'].overflow).toBe(1);
    }
  });

  // 300 for the digest's own row, 303 twice for `p v`, 307 twice for `data`,
  // and 312 twice for a second name of four characters.
  it.each([
    [2144, 2, 0],
    [2143, 1, 1],
  ])(
    'leaves room for the rows of a name still to come, with %i bytes',
    (bytes, entries, overflow) => {
      const bounds = { ...SHAPE_BOUNDS, names: 2, keyLength: 4, bytes };
      const digest = emptyShapes();
      addEventShape(digest, { name: 'p v', data: {} }, bounds);
      expect(countEntries(digest)).toBe(entries);
      expect(digest.names['p v'].overflow).toBe(overflow);

      for (const name of ['価格 価', 'r v'])
        addEventShape(digest, { name, data: { id: 1 } }, bounds);
      expect(Object.keys(digest.names)).toEqual(['p v', '価格 価']);
      expect(digest.overflow).toBe(1);
    },
  );

  it('gives no room back for names past a smaller bound', () => {
    const digest = digestOf({ name: 'a a' }, { name: 'b b' });
    // 300, 303 twice for each name, and 307 twice for `data`.
    const bounds = { ...SHAPE_BOUNDS, names: 1, bytes: 2125 };
    addEventShape(digest, { name: 'a a', data: {} }, bounds);
    expect(countEntries(digest)).toBe(1);
  });

  it('bounds nothing with names, entries and bytes at Infinity', () => {
    const bounds = {
      ...SHAPE_BOUNDS,
      names: Infinity,
      entries: Infinity,
      bytes: Infinity,
    };
    const digest = emptyShapes();
    for (let i = 0; i < 3000; i++)
      addEventShape(digest, { name: `page v${i}`, data: { id: 1 } }, bounds);

    expect(Object.keys(digest.names)).toHaveLength(3000);
    expect(countEntries(digest)).toBe(12_000);
    expect(digest.overflow).toBe(0);
    expect(digest.names['page v2999'].overflow).toBe(0);

    const copy = emptyShapes();
    expect(addShapeEntries(copy, shapeEntries(digest), bounds)).toBe(0);
    expect(copy).toEqual(digest);
  });

  it('goes on within the bounds on a digest read back from JSON', () => {
    const copy: ShapeDigest = JSON.parse(
      JSON.stringify(digestOf({ name: 'page view', data: keys(100) })),
    );
    addEventShape(copy, { name: 'page view', data: { k0: 1, extra: 1 } });

    expect(copy.names['page view'].paths.data.overflow).toBe(1);
    expect(copy.names['page view'].paths['data.k0'].present).toBe(2);
  });

  it('counts an event named like a member of every object', () => {
    const digest = digestOf({ name: '__proto__' }, { name: 'constructor' });

    expect(Object.keys(digest.names)).toEqual(['__proto__', 'constructor']);
    expect(digest.names.constructor).toMatchObject({ events: 1 });
    expect({}).not.toHaveProperty('events');
  });

  it('never walks id, timestamp, timing, source and the name fields', () => {
    const { paths } = digestOf({
      name: 'page view',
      id: 'e1',
      entity: 'page',
      action: 'view',
      trigger: 'load',
      timestamp: 1,
      timing: 2,
      source: { type: 'browser' },
      consent: { marketing: true },
    }).names['page view'];

    expect(Object.keys(paths)).toEqual(['consent', 'consent.marketing']);
  });

  it('keeps no value', () => {
    const event: WalkerOS.DeepPartialEvent = {
      name: 'order complete',
      data: { id: 'val-data', total: 918273, list: ['val-item', 564738] },
      globals: { lang: 'val-globals' },
      custom: { deep: { er: 'val-custom' } },
      user: { email: 'val-user@example.com' },
      context: { test: ['val-context', 837465] },
      nested: [{ entity: 'val-entity', data: { sku: 'val-nested' } }],
      id: 'val-id',
      source: { type: 'val-source' },
      timestamp: 1928374655,
    };
    const text = JSON.stringify(digestOf(event));

    expect(text).toContain('nested.*.data.sku');
    expect(text).not.toContain('val-');
    for (const number of ['918273', '564738', '837465', '1928374655'])
      expect(text).not.toContain(number);
  });
});

describe('shapeEntries', () => {
  it('writes one row per name, path and slot, and none for an empty digest', () => {
    const digest = digestOf(
      { name: 'page view', data: { 'og:title': 'a', 'a.b': 1 } },
      { name: 'page view', data: { 'og:title': null } },
      { name: '' },
    );

    const shape = { metric: 'shape', name: 'page view' };
    expect(shapeEntries(digest)).toEqual([
      { metric: 'events', name: '', code: 'overflow', value: 1 },
      { metric: 'events', name: 'page view', code: '', value: 2 },
      { ...shape, code: 'data:present', value: 2 },
      { ...shape, code: 'data:overflow', value: 1 },
      { ...shape, code: 'data:object', value: 2 },
      { ...shape, code: 'data.og:title:present', value: 2 },
      { ...shape, code: 'data.og:title:string', value: 1 },
      { ...shape, code: 'data.og:title:null', value: 1 },
    ]);
    expect(shapeEntries(emptyShapes())).toEqual([]);
  });
});

describe('addShapeEntries', () => {
  const full: WalkerOS.DeepPartialEvent = {
    name: 'order complete',
    data: { id: 'a', total: 1, sale: null, 'og:title': 'a', 'a.b': 1 },
    globals: { lang: 'en' },
    custom: { deep: { er: { and: { more: { than: { six: 1 } } } } } },
    user: { id: 'u' },
    context: { test: ['engagement', 0] },
    nested: [{ entity: 'product', data: { id: 'a' } }],
    consent: { marketing: true },
  };
  const unreadable: WalkerOS.DeepPartialEvent = {
    name: 'order complete',
    get data(): WalkerOS.Properties {
      throw new Error('val-getter');
    },
  };
  const row = (code: string, value = 1, name = 'page view'): ShapeEntry => ({
    metric: 'shape',
    name,
    code,
    value,
  });
  const events = (value: number, name = 'page view'): ShapeEntry => ({
    metric: 'events',
    name,
    code: '',
    value,
  });

  it('reads back what a digest over every section wrote, in any order', () => {
    const digest = digestOf(full, unreadable, { name: '__proto__' }, {});
    const entries = shapeEntries(digest);
    expect(digest.names['order complete'].overflow).toBe(1);
    expect(entries).toContainEqual(
      row('custom.deep.er.and.more.than:overflow', 1, 'order complete'),
    );

    for (const rows of [entries, [...entries].reverse()]) {
      const copy = emptyShapes();
      expect(addShapeEntries(copy, rows)).toBe(0);
      expect(copy).toEqual(digest);
    }
  });

  it('reads back a step without room for one more row, in any order', () => {
    const digest = emptyShapes();
    for (let i = 0; i < 60; i++)
      addEventShape(digest, {
        name: `order complete${i}`,
        data: keys(18, 'quantity'),
        globals: keys(18, 'quantity'),
      });
    const entries = shapeEntries(digest);
    expect(Object.keys(digest.names)).toHaveLength(60);
    expect(digest.names['order complete59'].overflow).toBe(1);

    for (const rows of [entries, [...entries].reverse()]) {
      const copy = emptyShapes();
      expect(addShapeEntries(copy, rows)).toBe(0);
      expect(copy).toEqual(digest);
    }
  });

  it('adds up the rows of two digests, in any order and in one call', () => {
    const first = [full, { name: 'page view', data: { id: 1 } }, {}];
    const second = [{ name: 'page view', data: { id: 'a', b: 1 } }, unreadable];
    const a = shapeEntries(digestOf(...first));
    const b = shapeEntries(digestOf(...second));

    for (const calls of [[a, b], [b, a], [[...a, ...b]]]) {
      const digest = emptyShapes();
      for (const rows of calls) addShapeEntries(digest, rows);
      expect(digest).toEqual(digestOf(...first, ...second));
    }
  });

  // JSON, as a browser sends it: the rows need not have the row's types.
  it.each([
    ['a value of 0', { value: 0 }],
    ['a negative value', { value: -1 }],
    ['a fraction', { value: 1.5 }],
    ['a value past the safe integers', { value: 2 ** 53 }],
    ['a value that is no number', { value: '1' }],
    ['a metric it does not know', { metric: 'in' }],
    ['a name that is no string', { name: 1 }],
    ['a name of 65 characters', { ...events(1, 'n'.repeat(65)) }],
    ['a name with a control character', { ...events(1, 'page\nview') }],
    ['a shape without a name', { name: '' }],
    ['a name no row counts the events of', { name: 'cart view' }],
    ['a code that is no string', { code: 1 }],
    ['a code without a colon', { code: 'data' }],
    ['a word that is no type', { code: 'data:integer' }],
    ['a path outside the sections', { code: 'source.type:string' }],
    ['a type without a path', { code: ':string' }],
    ['an empty segment', { code: 'data.:present' }],
    ['a segment of 65 characters', { code: `data.${'k'.repeat(65)}:present` }],
    ['a segment with a control character', { code: 'data.a\u0000:present' }],
    ['a path without its parent', { code: 'data.a.b:present' }],
    ['a type without its path', { code: 'data.a:string' }],
    ['an overflow without its path', { code: 'data.a:overflow' }],
    ['a code on the events of a name', { metric: 'events', code: 'x' }],
    [
      'the empty name without its code',
      { metric: 'events', name: '', code: '' },
    ],
  ])('refuses %s', (_, change) => {
    const base = [events(2), row('data:present', 2), row('data:object', 2)];
    const digest = emptyShapes();
    const sent: ShapeEntry[] = JSON.parse(
      JSON.stringify([{ ...row('data.id:present'), ...change }, ...base]),
    );

    expect(addShapeEntries(digest, sent)).toBe(1);
    expect(shapeEntries(digest)).toEqual(base);
  });

  it('refuses a path of depth 7 below its parents', () => {
    const paths = ['data', 'data.a', 'data.a.b', 'data.a.b.c', 'data.a.b.c.d'];
    const kept = [...paths, 'data.a.b.c.d.e'];
    const digest = emptyShapes();

    expect(
      addShapeEntries(digest, [
        events(1),
        ...[...kept, 'data.a.b.c.d.e.f'].map((path) => row(`${path}:present`)),
      ]),
    ).toBe(1);
    expect(Object.keys(digest.names['page view'].paths)).toEqual(kept);
  });

  it('counts the events of the 201st name as overflow, its rows with it', () => {
    const digest = emptyShapes();
    const refused = addShapeEntries(digest, [
      row('data:present', 3, 'page v200'),
      ...Array.from({ length: 201 }, (_, i) => events(3, `page v${i}`)),
    ]);

    expect(refused).toBe(0);
    expect(Object.keys(digest.names)).toHaveLength(200);
    expect(digest).toMatchObject({ events: 603, overflow: 3 });
  });

  it('counts the largest child cut at a parent as its overflow, once per call', () => {
    const digest = digestOf({ name: 'page view', data: keys(99) });
    const rows = [
      events(9),
      row('data:present', 9),
      row('data.k0:present', 9),
      row('data.last:present', 2),
      row('data.first past:present', 7),
      row('data.first past:object', 7),
      row('data.first past.id:present', 7),
      row('data.first past.id:string', 7),
      row('data.second past:present', 5),
    ];

    expect(addShapeEntries(digest, rows)).toBe(0);
    const { overflow, paths } = digest.names['page view'];
    expect(overflow).toBe(0);
    expect(paths.data).toEqual({
      present: 10,
      types: { object: 1 },
      overflow: 7,
    });
    expect(paths['data.last'].present).toBe(2);
    expect(Object.keys(paths)).toHaveLength(101);

    // The events of an overflow row can be those behind the cut.
    addShapeEntries(digest, [...rows, row('data:overflow', 6)]);
    expect(digest.names['page view'].paths.data.overflow).toBe(14);
  });

  it.each([
    ['entries', { entries: 4 }],
    // 300 for the digest's own row, then 309 twice, 313 twice and 316 twice.
    ['bytes', { names: 1, bytes: 2176 }],
  ])('counts what goes past the bound of %s in the name', (_, bound) => {
    const bounds = { ...SHAPE_BOUNDS, ...bound };
    const rows = [
      events(9),
      row('data:present', 9),
      row('data:object', 9),
      row('data.id:present', 8),
      row('data.id:string', 8),
    ];
    const digest = emptyShapes();
    expect(addShapeEntries(digest, rows, bounds)).toBe(0);
    expect(shapeEntries(digest)).toEqual(rows);

    // Every new entry goes past it: a path, a type and an overflow slot.
    addShapeEntries(
      digest,
      [
        events(9),
        row('data.id:number', 4),
        row('data.sku:present', 6),
        row('data.sku:string', 6),
        row('data:overflow', 5),
      ],
      bounds,
    );
    expect(digest.names['page view']).toMatchObject({
      events: 18,
      overflow: 6,
    });
    expect(countEntries(digest)).toBe(4);
  });

  it('keeps the totals right for the events counted after it', () => {
    const bounds = { ...SHAPE_BOUNDS, children: 2, entries: 7 };
    const digest = emptyShapes();
    // `c` and `d` share the one overflow slot of `data`, in both calls.
    for (let i = 0; i < 2; i++)
      addShapeEntries(
        digest,
        [
          events(1),
          row('data:present'),
          row('data:object'),
          ...['a', 'b', 'c', 'd'].map((key) => row(`data.${key}:present`)),
          row('data.a:number'),
        ],
        bounds,
      );
    expect(countEntries(digest)).toBe(6);

    addEventShape(digest, { name: 'page view', data: { b: 1, e: 1 } }, bounds);
    expect(countEntries(digest)).toBe(7);
    expect(digest.names['page view'].overflow).toBe(0);
    expect(digest.names['page view'].paths.data.overflow).toBe(3);

    addEventShape(digest, { name: 'page view', data: { a: 'x' } }, bounds);
    expect(countEntries(digest)).toBe(7);
    expect(digest.names['page view'].overflow).toBe(1);
  });

  it('keeps a count it would accept again when the sum leaves the safe integers', () => {
    const digest = emptyShapes();
    for (let i = 0; i < 2; i++)
      addShapeEntries(digest, [events(Number.MAX_SAFE_INTEGER)]);

    expect(shapeEntries(digest)).toEqual([events(Number.MAX_SAFE_INTEGER)]);
  });
});
