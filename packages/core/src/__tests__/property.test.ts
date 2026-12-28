import { castToProperty, filterValues, isPropertyType } from '..';

describe('property', () => {
  test('isPropertyType', () => {
    expect(isPropertyType('string')).toBeTruthy();
    expect(isPropertyType(1)).toBeTruthy();
    expect(isPropertyType(true)).toBeTruthy();
    expect(isPropertyType(undefined)).toBeTruthy();
    expect(isPropertyType({})).toBeTruthy();
    expect(isPropertyType({ a: '', b: 1, c: true, d: undefined })).toBe(true);
    expect(isPropertyType([])).toBeTruthy();
    expect(isPropertyType([1, '', true, undefined, {}])).toBeTruthy();

    expect(isPropertyType(NaN)).toBeFalsy();
    expect(isPropertyType(Symbol(''))).toBeFalsy();
    expect(isPropertyType(() => {})).toBeFalsy();
    expect(isPropertyType(new Date())).toBeFalsy();
  });

  test('filterValues', () => {
    expect(filterValues('string')).toBe('string');
    expect(filterValues(1)).toBe(1);
    expect(filterValues(true)).toBe(true);
    expect(filterValues(undefined)).toBe(undefined);
    expect(filterValues(null)).toBeNull();
    expect(filterValues(NaN)).toBe(undefined);
    expect(filterValues(Infinity)).toBe(undefined);
    expect(filterValues(Symbol(''))).toBe(undefined);
    expect(filterValues(() => {})).toBe(undefined);
    expect(filterValues(new Date(5))).toBe(5);
    expect(filterValues({})).toStrictEqual({});
    expect(
      filterValues({
        foo: '',
        bar: ['', jest.fn()],
        a: jest.fn(),
        b: new Map(),
        c: NaN,
        d: -Infinity,
      }),
    ).toStrictEqual({ foo: '', bar: ['', undefined] });
  });

  describe('null is an event value, mapping unchanged', () => {
    test.each<[string, unknown]>([
      ['null', null],
      ['a nested null', { a: null }],
      ['null in an array', [null]],
    ])('isPropertyType accepts %s', (_, value) => {
      expect(isPropertyType(value)).toBe(true);
    });

    test.each<[string, unknown]>([
      ['null', null],
      ['a nested null', { a: null }],
      ['null in an array', [1, null]],
    ])('castToProperty refuses %s', (_, value) => {
      expect(castToProperty(value)).toBeUndefined();
    });
  });

  describe('filterValues hardening', () => {
    type Graph = Record<string, unknown>;
    const looped = (fields: Graph = {}): Graph => {
      const loop: Graph = { typed: 'text', ...fields };
      loop.self = loop;
      return loop;
    };
    const endless = () => {
      const list: unknown[] = [1];
      list.push(list);
      return list;
    };
    // parent -> child -> item -> child, and parent -> late -> item: `late` is
    // walked last and still leads back to itself, through all the others.
    const family = () => {
      const parent: Graph = { typed: 'text' };
      const child: Graph = { typed: 'text', parent };
      const item: Graph = { typed: 'text', child };
      const late: Graph = { typed: 'text', item };
      child.item = item;
      parent.child = child;
      parent.late = late;
      return { parent, child, item, late };
    };
    const { parent, child, item, late } = family();
    const shared = { v: 1 };
    const { proxy: revoked, revoke } = Proxy.revocable<Graph>({}, {});
    revoke();

    test.each<[string, unknown, unknown]>([
      ['an object that holds itself', { id: 1, a: looped() }, { id: 1 }],
      ['a list that holds itself', { id: 1, a: endless() }, { id: 1 }],
      ['both of two that hold each other', { parent, child }, {}],
      ['each part, the first part first', { parent, child, item, late }, {}],
      ['each part, the first part last', { late, item, child, parent }, {}],
      [
        'only the part, not what holds it',
        { cart: { id: 1, item } },
        { cart: { id: 1 } },
      ],
    ])('leaves out %s', (_, value, left) => {
      expect(filterValues(value)).toStrictEqual(left);
    });

    test.each<[string, unknown, unknown]>([
      ['side by side', { a: shared, b: shared }, { a: { v: 1 }, b: { v: 1 } }],
      [
        'beside an object that holds itself and it',
        { a: shared, loop: looped({ shared }), b: shared },
        { a: { v: 1 }, b: { v: 1 } },
      ],
      [
        'after one',
        { loop: looped({ shared }), a: shared, b: { shared } },
        { a: { v: 1 }, b: { shared: { v: 1 } } },
      ],
    ])('keeps a shared object at each place, %s', (_, value, left) => {
      expect(filterValues(value)).toStrictEqual(left);
    });

    test('keeps an object beside a value it cannot read', () => {
      expect(
        filterValues({ a: revoked, order: { id: 1, draft: revoked } }),
      ).toStrictEqual({ order: { id: 1 } });
    });

    test.each([
      ['objects', '{"a":', '}'],
      ['lists', '[', ']'],
    ])('leaves out %s deeper than 100 levels', (_, open, close) => {
      const nested = (levels: number): unknown =>
        JSON.parse(open.repeat(levels) + '1' + close.repeat(levels));
      const levelsOf = (value: unknown): number =>
        typeof value === 'object' && value !== null
          ? 1 + levelsOf(Object.values(value)[0])
          : 0;

      expect(filterValues(nested(100))).toStrictEqual(nested(100));
      expect(levelsOf(filterValues(nested(101)))).toBe(100);
      expect(levelsOf(filterValues(nested(20_000)))).toBe(100);
    });

    test('cuts each of many linked objects at 100 levels', () => {
      const chain: Graph[] = [{}];
      for (let i = 1; i < 300; i++) chain.push({ before: chain[i - 1] });

      const kept = JSON.stringify(filterValues(chain));

      // The list itself is the first level, the last object holds nothing.
      expect(kept.match(/(\{"before":)+/g)?.pop()).toHaveLength(
        '{"before":'.length * 98,
      );
    });

    // An object of this size is read once and its copy used again, but not
    // where the limit cuts another part of it.
    test('cuts shared objects as if each place had its own', () => {
      const large = (rest: object) => ({ ...rest, rows: Array(200).fill(1) });
      const cart = large({ a: { b: {} } });
      const item = large({ a: { b: {} } });
      const order = large({ item });
      const under = (levels: number, end: object): object =>
        levels ? { next: under(levels - 1, end) } : end;
      const value = {
        cutFirst: under(97, cart),
        cart,
        item,
        order,
        cutLast: under(96, order),
      };

      expect(filterValues(value)).toStrictEqual(
        filterValues(JSON.parse(JSON.stringify(value))),
      );
    });

    test('leaves out a value of more than 1,000,000, never keeps a part', () => {
      const list = Array(600_000).fill(1);
      // The limit is met inside `list`, which is whole beside it.
      const over = { first: Array(600_000).fill(1), list };

      const kept = filterValues({ over, list });

      expect(kept).not.toHaveProperty('over');
      expect(kept).toHaveProperty(['list', 599_999], 1);
      expect(
        filterValues(Object.assign(new Map(), { toJSON: () => over })),
      ).toBeUndefined();
    });

    // The limit ends the read of `app` before its link to `label`.
    test('leaves out an object that leads back to itself after a cut one', () => {
      const app: Graph = { typed: 'text' };
      const part = { app };
      const label = { text: 'Buy', part };
      app.part = part;
      app.records = Array(1_000_000).fill(1);
      app.label = label;

      expect(filterValues({ id: 1, app, label })).toStrictEqual({ id: 1 });
    });

    // Above and below the limit of 100 levels.
    test.each([30, 150])(
      'reads objects that share others over %i levels a limited number of times',
      (levels) => {
        let reads = 0;
        let value: Graph = {};
        for (let level = 0; level < levels; level++) {
          const shared = value;
          value = {
            left: shared,
            // Ends a walk that goes every way, more than a billion here.
            get right() {
              return reads++ < 100_000 ? shared : undefined;
            },
          };
        }

        filterValues(value);

        expect(reads).toBeLessThan(100_000);
      },
    );

    // As React hands a page's records to rows that all lead to each other.
    test('reads a list once that linked objects at many levels share', () => {
      let reads = 0;
      const list = Object.defineProperty(Array(200).fill(1), 0, {
        enumerable: true,
        get: () => ++reads,
      });
      const top: Graph = {};
      let row = top;
      for (let i = 0; i < 90; i++) {
        const next: Graph = { list, before: row };
        row.next = next;
        row = next;
      }

      expect(filterValues({ id: 'cta', top })).toStrictEqual({ id: 'cta' });
      expect(reads).toBe(1);
    });

    test('drops a key whose getter throws', () => {
      const source = {
        ok: 1,
        get boom(): number {
          throw new Error('boom');
        },
      };
      expect(filterValues(source)).toStrictEqual({ ok: 1 });
    });

    test('never throws on a proxy whose ownKeys throws', () => {
      const proxy = new Proxy(
        {},
        {
          ownKeys() {
            throw new Error('x');
          },
        },
      );
      expect(filterValues(proxy)).toBeUndefined();
    });

    test('keeps null, turns a Date into its timestamp, drops host objects and functions', () => {
      expect(
        filterValues({
          id: 'x',
          n: null,
          d: new Date(0),
          bad: new Date('x'),
          m: new Map(),
          f: () => 1,
          u: undefined,
        }),
      ).toStrictEqual({ id: 'x', n: null, d: 0 });
    });

    test.each<[string, boolean | undefined, unknown]>([
      [
        'keeps the place of what a list leaves out, not an empty one',
        undefined,
        ['a', undefined, undefined, null, { list: [undefined, 1] }],
      ],
      ['closes both in a dense list', true, ['a', null, { list: [1] }]],
    ])('%s', (_, dense, left) => {
      const list: unknown[] = ['a', () => 1, looped(), null];
      list[6] = { list: [undefined, 1] };
      expect(filterValues(list, dense)).toStrictEqual(left);
    });

    test('copies: a later change does not reach the event', () => {
      const items = [{ id: 'a' }];
      const kept = filterValues({ items });
      items[0].id = 'b';
      items.pop();
      expect(kept).toStrictEqual({ items: [{ id: 'a' }] });
    });

    // As decimal libraries name their class.
    class Amount {
      constructor(private readonly text: string) {}
      get [Symbol.toStringTag]() {
        return 'Amount';
      }
      toJSON(): unknown {
        return this.text;
      }
    }
    class Bad extends Amount {
      constructor(private readonly answer: (self: Bad) => unknown) {
        super('');
      }
      toJSON() {
        return this.answer(this);
      }
    }
    class Money {
      constructor(readonly cents: number) {}
      toJSON() {
        return 'text';
      }
    }

    test.each<[string, unknown, unknown]>([
      ['a decimal', new Amount('19.90'), '19.90'],
      ['a URL', new URL('https://shop.example/p1'), 'https://shop.example/p1'],
      [
        'one that answers an object',
        new Bad(() => ({ at: new Date(5), call: () => 1 })),
        { at: 5 },
      ],
      ['its own fields when it has some', new Money(1990), { cents: 1990 }],
    ])('gives the JSON form of %s', (_, value, form) => {
      expect(filterValues({ value })).toStrictEqual({ value: form });
    });

    test.each<[string, Bad]>([
      [
        'throws',
        new Bad(() => {
          throw new Error('no form');
        }),
      ],
      ['answers itself', new Bad((self) => self)],
      ['answers an object that holds it', new Bad((self) => ({ self }))],
      [
        'never ends',
        new Bad(function next() {
          return new Bad(next);
        }),
      ],
    ])('loses only a value whose toJSON %s', (_, value) => {
      expect(
        filterValues({ id: 1, value, order: { id: 2, value } }),
      ).toStrictEqual({ id: 1, order: { id: 2 } });
    });

    test('drops a __proto__ key', () => {
      const input: unknown = JSON.parse('{"__proto__":null,"a":1}');
      const result = filterValues(input);
      expect(result).toStrictEqual({ a: 1 });
      expect(Object.getPrototypeOf(result)).toBe(Object.prototype);
    });

    test('reads each fiber once and leaves them out, as React fibers link them', () => {
      let reads = 0;
      class Fiber {
        declare readonly id: string;
        return?: Fiber;
        child?: Fiber;
        sibling?: Fiber;
        alternate?: Fiber;
        constructor(id: string) {
          Object.defineProperty(this, 'id', {
            enumerable: true,
            get: () => {
              reads++;
              return id;
            },
          });
        }
      }
      // A tree of depth 3 and fan 2 (15 fibers), linked to its parent,
      // first child and next sibling.
      const tree = (id: string, depth: number, parent?: Fiber): Fiber => {
        const node = new Fiber(id);
        node.return = parent;
        if (depth > 0) {
          const first = tree(`${id}.0`, depth - 1, node);
          first.sibling = tree(`${id}.1`, depth - 1, node);
          node.child = first;
        }
        return node;
      };
      // Each fiber and its twin in the other tree point at each other.
      const link = (a?: Fiber, b?: Fiber): void => {
        if (!a || !b) return;
        a.alternate = b;
        b.alternate = a;
        link(a.child, b.child);
        link(a.sibling, b.sibling);
      };
      const rootA = tree('a', 3);
      link(rootA, tree('b', 3));

      const result = filterValues({ event: 'click', _targetInst: rootA });

      expect(reads).toBe(30);
      expect(result).toStrictEqual({ event: 'click' });
    });

    test("keeps the values of an element's dataset", () => {
      const dataset = Object.defineProperty(
        { price: '49.9' },
        Symbol.toStringTag,
        { value: 'DOMStringMap' },
      );
      expect(filterValues(dataset)).toStrictEqual({ price: '49.9' });
    });

    test('turns an arguments object into an array', () => {
      const gtagArgs = (function (..._params: unknown[]) {
        return arguments;
      })('consent', 'update', { ad_storage: 'granted' });
      expect(filterValues(gtagArgs)).toStrictEqual([
        'consent',
        'update',
        { ad_storage: 'granted' },
      ]);
    });
  });
});
