import type { Destination, Flow, WalkerOS } from '../types';
import type { InventoryFacts, KeyFacts } from '../inventory';
import type { ShapeDigest } from '../shapes';
import { compareInventory, mergeObservedKeys } from '../inventory';
import { defaultContracts } from '../contracts';
import { resolveContracts } from '../contract';
import { addEventShape, emptyShapes, SHAPE_BOUNDS } from '../shapes';

function digestOf(...events: WalkerOS.DeepPartialEvent[]): ShapeDigest {
  const digest = emptyShapes();
  for (const event of events) addEventShape(digest, event);
  return digest;
}

function keyOf(
  { events }: InventoryFacts,
  name: string,
  path: string,
): KeyFacts | undefined {
  return events
    .find((event) => event.name === name)
    ?.keys.find((key) => key.path === path);
}

/** A rule whose `product view` entry declares these `data` keys. */
function dataRule(
  properties: Record<string, unknown>,
  required?: string[],
): Flow.ContractRule {
  const data = { type: 'object', properties, ...(required && { required }) };
  return { events: { product: { view: { properties: { data } } } } };
}

/** The facts of `data.key` for one declaration and the values it was seen with. */
function factsOf(declared: unknown, ...values: WalkerOS.Property[]) {
  const shapes = digestOf(
    ...values.map((key) => ({ name: 'product view', data: { key } })),
  );
  const found = keyOf(
    compareInventory({ rule: dataRule({ key: declared }) }, shapes),
    'product view',
    'data.key',
  );
  return { declared: found?.declared, facts: found?.facts };
}

describe('compareInventory', () => {
  it('plans exact entries of the rule or the plan, never a wildcard', () => {
    const { events } = compareInventory(
      {
        rule: { events: { product: { view: {}, '*': {} } } },
        plan: { events: { cart: { add: {} } } },
      },
      digestOf(
        { name: 'product view' },
        { name: 'product add' },
        { name: 'page view' },
        { name: 'page view' },
      ),
    );

    expect(events).toEqual([
      expect.objectContaining({
        name: 'cart add',
        entity: 'cart',
        action: 'add',
        standing: 'planned-unseen',
        judged: 'exact',
        seen: 0,
      }),
      expect.objectContaining({
        name: 'page view',
        standing: 'seen-unplanned',
        judged: 'none',
        seen: 2,
      }),
      expect.objectContaining({
        name: 'product add',
        standing: 'seen-unplanned',
        judged: 'wildcard',
        seen: 1,
      }),
      expect.objectContaining({
        name: 'product view',
        standing: 'planned-seen',
        judged: 'exact',
        seen: 1,
      }),
    ]);
  });

  it('tells an entry of the rule from one of the plan', () => {
    const rule = {
      events: { product: { view: {}, '*': {} }, '*': { add: {} } },
    };
    const { events } = compareInventory(
      { rule, plan: { events: { product: { view: {} }, cart: { add: {} } } } },
      digestOf({ name: 'product add' }),
    );

    expect(
      events.map(({ name, judged, inContract }) => [name, judged, inContract]),
    ).toEqual([
      ['cart add', 'exact', false],
      ['product add', 'wildcard', false],
      ['product view', 'exact', true],
    ]);
  });

  it('judges a planned event by the wildcards of the rule too', () => {
    const facts = compareInventory(
      {
        rule: {
          events: {
            product: {
              '*': {
                properties: {
                  data: { properties: { id: { type: 'string' } } },
                },
              },
            },
          },
        },
        plan: dataRule({ id: {}, color: {} }),
      },
      digestOf({ name: 'product view', data: { id: 1, color: 'red' } }),
    );

    expect(keyOf(facts, 'product view', 'data.id')).toMatchObject({
      declared: ['string'],
      facts: ['types-differ'],
    });
    expect(keyOf(facts, 'product view', 'data.color')).toMatchObject({
      declared: null,
      facts: ['untyped'],
    });
  });

  it('keeps the types of the rule where the plan only names the key', () => {
    const facts = compareInventory(
      {
        rule: dataRule({ id: { type: 'string' } }),
        plan: dataRule({ id: {}, sku: {} }),
      },
      digestOf(),
    );

    expect(keyOf(facts, 'product view', 'data.id')).toMatchObject({
      declared: ['string'],
      facts: [],
    });
    expect(keyOf(facts, 'product view', 'data.sku')?.facts).toEqual([
      'untyped',
    ]);
  });

  it.each<
    [string, unknown, WalkerOS.Property[], KeyFacts['declared'], string[]]
  >([
    ['the declared type', { type: 'number' }, [1, 1.5], ['number'], []],
    [
      'another type',
      { type: 'number' },
      [1, 'a'],
      ['number'],
      ['types-differ'],
    ],
    ['an integer', { type: 'integer' }, [1, 1.5], 'integer', ['integer']],
    [
      'an integer seen as text',
      { type: ['integer', 'null'] },
      ['1'],
      ['number', 'null'],
      ['types-differ', 'integer'],
    ],
    [
      'anyOf',
      { anyOf: [{ type: 'string' }, { type: 'null' }] },
      ['a', null],
      ['string', 'null'],
      [],
    ],
    [
      'oneOf with a branch without a type',
      { oneOf: [{ type: 'string' }, { minimum: 1 }] },
      [1],
      null,
      ['untyped'],
    ],
    [
      'allOf',
      { type: ['string', 'number'], allOf: [{ type: ['number', 'null'] }] },
      [1, 'a'],
      ['number'],
      ['types-differ'],
    ],
    [
      'enum',
      { enum: ['s', 1, null] },
      [true],
      ['string', 'number', 'null'],
      ['types-differ'],
    ],
    ['const', { const: 'a' }, [1], ['string'], ['types-differ']],
    [
      'integer beside enum',
      { type: 'integer', enum: [1, 2] },
      [1],
      'integer',
      ['integer'],
    ],
    ['a reference', { $ref: '#/$defs/id' }, ['a'], null, ['untyped']],
    ['a boolean schema', true, ['a'], null, ['untyped']],
    [
      'an array typed by position',
      { type: 'array', prefixItems: [{ type: 'string' }] },
      [['a']],
      ['array'],
      [],
    ],
  ])('reads %s', (_, schema, values, declared, facts) => {
    expect(factsOf(schema, ...values)).toEqual({ declared, facts });
  });

  it('tells a required key absent only where its parent was there', () => {
    const rule = dataRule({ id: { type: 'string' } }, ['id', 'sku']);
    const facts = compareInventory(
      { rule },
      digestOf(
        { name: 'product view', data: { id: 'a' } },
        { name: 'product view', data: { id: 'b', color: 'red' } },
        { name: 'product view' },
      ),
    );

    expect(keyOf(facts, 'product view', 'data.id')).toMatchObject({
      required: true,
      present: 2,
      facts: [],
    });
    expect(keyOf(facts, 'product view', 'data.sku')).toMatchObject({
      required: true,
      present: 0,
      facts: ['required-absent', 'untyped'],
    });
    expect(keyOf(facts, 'product view', 'data.color')).toMatchObject({
      required: false,
      facts: ['undeclared'],
    });
  });

  // The collector gives every event its sections, empty ones too, and a page
  // its consent: neither is something a contract left out.
  it('calls no section undeclared, and no consent the rule says nothing of', () => {
    const event = {
      name: 'product view',
      data: { id: 'a' },
      user: {},
      globals: { lang: 'de' },
      context: {},
      consent: { analytics: true },
    };
    const undeclared = (rule: Flow.ContractRule) =>
      compareInventory({ rule }, digestOf(event))
        .events[0].keys.filter(({ facts }) => facts.includes('undeclared'))
        .map(({ path }) => path);

    const rule = dataRule({ id: { type: 'string' } });
    expect(undeclared(rule)).toEqual(['globals.lang']);
    expect(
      undeclared({
        ...rule,
        schema: { properties: { consent: { properties: { marketing: {} } } } },
      }),
    ).toEqual(['consent.analytics', 'globals.lang']);
  });

  it('claims no absence of a key that may be past a bound', () => {
    const shapes = emptyShapes();
    const bounds = { ...SHAPE_BOUNDS, children: 1 };
    addEventShape(
      shapes,
      { name: 'product view', data: { a: 1, id: 1 } },
      bounds,
    );
    const facts = compareInventory({ rule: dataRule({}, ['id']) }, shapes);

    expect(keyOf(facts, 'product view', 'data.id')?.facts).toEqual(['untyped']);
    expect(keyOf(facts, 'product view', 'data')).toMatchObject({
      overflow: 1,
      facts: ['overflow'],
    });
  });

  it.each<[string, number, string[]]>([
    ['one without the key had overflow', 2, []],
    ['a third had neither', 3, ['required-absent']],
  ])('on a sum of digests, where %s', (_, events, facts) => {
    const shapes: ShapeDigest = {
      events,
      overflow: 0,
      names: {
        'product view': {
          events,
          overflow: 0,
          paths: {
            data: { present: events, types: { object: events }, overflow: 1 },
            'data.id': { present: 1, types: { string: 1 } },
          },
        },
      },
    };
    const rule = dataRule({ id: { type: 'string' } }, ['id']);
    const of = (digest: ShapeDigest) =>
      keyOf(compareInventory({ rule }, digest), 'product view', 'data.id');

    expect(of(shapes)?.facts).toEqual(facts);
    // The overflow of the name counts like that of the parent.
    const { paths } = shapes.names['product view'];
    delete paths.data.overflow;
    shapes.names['product view'].overflow = 1;
    expect(of(shapes)?.facts).toEqual(facts);
  });

  it('judges no key of an event no schema selects', () => {
    const facts = compareInventory(
      {},
      digestOf({ name: 'product view', data: { id: 1, 'a.b': 1 } }),
    );

    expect(keyOf(facts, 'product view', 'data')?.facts).toEqual([
      'overflow',
      'unjudged',
    ]);
    expect(keyOf(facts, 'product view', 'data.id')).toEqual({
      path: 'data.id',
      declared: null,
      required: false,
      present: 1,
      types: [{ type: 'number', count: 1 }],
      overflow: 0,
      facts: ['unjudged'],
      readBy: [],
    });
  });

  it('applies the whole-event schema of the rule beside the entry', () => {
    const rule: Flow.ContractRule = {
      ...dataRule({ id: { type: 'string' } }),
      schema: {
        required: ['consent'],
        properties: {
          globals: { properties: { lang: { type: 'string' }, page: {} } },
          timestamp: { type: 'number' },
        },
      },
    };
    const facts = compareInventory(
      { rule },
      digestOf({ name: 'product view', globals: { lang: 1, extra: 1 } }),
    );

    expect(keyOf(facts, 'product view', 'globals.lang')?.facts).toEqual([
      'types-differ',
    ]);
    expect(keyOf(facts, 'product view', 'globals.extra')?.facts).toEqual([
      'undeclared',
    ]);
    expect(facts.events[0].keys.map(({ path }) => path)).toEqual([
      'consent',
      'data',
      'data.id',
      'globals',
      'globals.extra',
      'globals.lang',
    ]);
    expect(keyOf(facts, 'product view', 'consent')?.facts).toEqual([
      'required-absent',
      'untyped',
    ]);
  });

  it('tells a key the schema cannot be read for from one it does not name', () => {
    const facts = compareInventory(
      {
        rule: dataRule({
          ref: { $ref: '#/$defs/size' },
          open: { additionalProperties: true },
          list: { type: 'array' },
          pattern: {
            patternProperties: { '^e': { type: 'string' } },
            additionalProperties: { type: 'string' },
          },
        }),
      },
      digestOf({
        name: 'product view',
        data: {
          ref: { eu: 42 },
          open: { eu: 42 },
          list: [42],
          pattern: { eu: 42 },
        },
      }),
    );

    expect(keyOf(facts, 'product view', 'data.list.*')?.facts).toEqual([
      'untyped',
    ]);
    expect(keyOf(facts, 'product view', 'data.pattern.eu')?.facts).toEqual([
      'untyped',
    ]);

    expect(keyOf(facts, 'product view', 'data.ref.eu')?.facts).toEqual([
      'untyped',
    ]);
    expect(keyOf(facts, 'product view', 'data.open.eu')?.facts).toEqual([
      'undeclared',
    ]);
  });

  it('takes additionalProperties as the declaration of a key without its own', () => {
    const facts = compareInventory(
      {
        rule: dataRule({
          sizes: {
            properties: { eu: { type: 'number' } },
            additionalProperties: { type: 'string' },
          },
        }),
      },
      digestOf({
        name: 'product view',
        data: { sizes: { eu: 42, us: 9, uk: '8' } },
      }),
    );

    expect(keyOf(facts, 'product view', 'data.sizes.eu')?.facts).toEqual([]);
    expect(keyOf(facts, 'product view', 'data.sizes.uk')?.facts).toEqual([]);
    expect(keyOf(facts, 'product view', 'data.sizes.us')).toMatchObject({
      declared: ['string'],
      facts: ['types-differ'],
    });
  });

  it.each<[string, Record<string, unknown>, KeyFacts['declared'], string[]]>([
    [
      'its positions',
      { prefixItems: [{ type: 'string' }, { type: 'number' }] },
      ['string', 'number'],
      ['types-differ'],
    ],
    [
      'its positions and the rest',
      {
        prefixItems: [{ type: 'string' }],
        items: { type: ['number', 'null'] },
      },
      ['string', 'number', 'null'],
      [],
    ],
    [
      'a list of items',
      { items: [{ type: 'string' }], additionalItems: { type: 'number' } },
      ['string', 'number'],
      ['types-differ'],
    ],
    [
      'a position without a type',
      { prefixItems: [{}, { type: 'number' }] },
      null,
      ['untyped'],
    ],
  ])('declares the items of an array by %s', (_, list, declared, facts) => {
    const found = compareInventory(
      { rule: dataRule({ list }) },
      digestOf({ name: 'product view', data: { list: ['a', 1, null] } }),
    );

    expect(keyOf(found, 'product view', 'data.list.*')).toMatchObject({
      declared,
      facts,
    });
  });

  it('names the keys of the products an order contains, and types none', () => {
    const { ecommerce } = resolveContracts(defaultContracts);
    const product = { entity: 'product', data: { id: 1, size: 'm' } };
    const facts = compareInventory(
      { rule: ecommerce },
      digestOf({ name: 'order complete', nested: [product] }),
    );
    const nested = (event: string, path: string) =>
      keyOf(facts, event, `nested.*.${path}`);

    expect(nested('order complete', 'data.id')?.facts).toEqual(['untyped']);
    expect(nested('order complete', 'data.size')?.facts).toEqual([
      'undeclared',
    ]);
    expect(nested('cart view', 'data.id')).toMatchObject({
      declared: null,
      required: false,
      present: 0,
    });
  });

  it('takes the types of the items where the list contains one too', () => {
    const items = { properties: { id: { type: 'string' } } };
    const contains = { properties: { id: { type: 'number' }, sku: {} } };
    const facts = compareInventory(
      { rule: dataRule({ list: { type: 'array', items, contains } }) },
      digestOf(),
    );

    expect(keyOf(facts, 'product view', 'data.list.*.id')?.declared).toEqual([
      'string',
    ]);
    expect(keyOf(facts, 'product view', 'data.list.*.sku')?.facts).toEqual([
      'untyped',
    ]);
  });

  it('declares consent and context by the default contract', () => {
    const facts = compareInventory(
      { rule: resolveContracts(defaultContracts).default },
      digestOf({
        name: 'page view',
        data: { id: '/' },
        consent: { marketing: true },
        context: { test: ['engagement', 0] },
      }),
    );

    expect(keyOf(facts, 'page view', 'consent.marketing')).toMatchObject({
      declared: ['boolean'],
      facts: [],
    });
    expect(keyOf(facts, 'page view', 'context.test')).toMatchObject({
      declared: ['array'],
      facts: [],
    });
    expect(keyOf(facts, 'page view', 'context.test.*')?.facts).toEqual([
      'untyped',
    ]);
  });

  it('names the destinations that read a key of this event', () => {
    const ga4: Destination.Config = {
      mapping: {
        order: {
          complete: {
            data: { map: { value: 'data.value', first: 'nested.0.data.id' } },
          },
        },
      },
    };
    const meta: Destination.Config = {
      mapping: {
        order: {
          '*': { data: { loop: ['data.items', { map: { p: 'price' } }] } },
        },
      },
    };
    const event = {
      data: { value: 1, items: [{ price: 1 }] },
      nested: [{ entity: 'product', data: { id: 'a' } }],
    };
    const facts = compareInventory(
      {
        destinations: {
          ga4,
          meta,
          api: { data: 'nested' },
          crm: { include: ['data'] },
        },
      },
      digestOf(
        { name: 'order complete', ...event },
        { name: 'product view', ...event },
      ),
    );
    const readBy = (name: string, path: string) =>
      keyOf(facts, name, path)?.readBy;

    expect(readBy('order complete', 'data.value')).toEqual(['ga4', 'crm']);
    expect(readBy('order complete', 'data.items.*.price')).toEqual([
      'meta',
      'crm',
    ]);
    expect(readBy('order complete', 'data.items')).toEqual(['crm']);
    expect(readBy('order complete', 'nested.*.data.id')).toEqual([
      'ga4',
      'api',
    ]);
    expect(readBy('product view', 'data.value')).toEqual(['crm']);
    expect(readBy('product view', 'nested.*.data.id')).toEqual(['api']);
  });

  it('names the destinations that read something by code', () => {
    const { events } = compareInventory(
      {
        destinations: {
          code: { data: { map: { id: 'data.id', name: '$code:(e) => e.id' } } },
          path: { data: 'data.id' },
          other: { mapping: { page: { view: { data: { fn: () => 1 } } } } },
        },
      },
      digestOf({ name: 'order complete' }),
    );

    expect(events[0].readByCode).toEqual(['code']);
  });

  it('carries both overflows', () => {
    const shapes = emptyShapes();
    const bounds = { ...SHAPE_BOUNDS, names: 1, entries: 2 };
    for (const name of ['product view', 'product add', 'page view'])
      addEventShape(shapes, { name, data: { id: 1 } }, bounds);

    expect(compareInventory({ plan: dataRule({}) }, shapes)).toMatchObject({
      overflow: 2,
      events: [{ name: 'product view', seen: 1, overflow: 1 }],
    });
  });

  it('refuses a rule whose parent it does not know', () => {
    expect(() =>
      compareInventory({ rule: { extend: 'default' } }, emptyShapes()),
    ).toThrow('resolveContracts');
  });

  it('finds nothing to report for the examples of the default contracts', () => {
    const resolved = resolveContracts(defaultContracts, {
      stripAnnotations: false,
    });
    for (const rule of Object.values(resolved)) {
      const shapes = emptyShapes();
      for (const actions of Object.values(rule.events ?? {}))
        for (const { examples } of Object.values(actions))
          if (Array.isArray(examples))
            for (const example of examples) addEventShape(shapes, example);

      const { events } = compareInventory({ rule }, shapes);
      expect(events.map(({ standing }) => standing)).not.toContain(
        'planned-unseen',
      );
      const differing = events.flatMap(({ name, keys }) =>
        keys
          .filter(({ facts }) =>
            facts.some(
              (fact) => fact === 'types-differ' || fact === 'required-absent',
            ),
          )
          .map(({ path }) => `${name}: ${path}`),
      );
      expect(differing).toEqual([]);
    }
  });
});

describe('mergeObservedKeys', () => {
  const shapes = digestOf(
    {
      name: 'product view',
      data: { id: 'a', price: 1.5, count: 2, list: [{ size: 'm' }] },
      context: { test: ['engagement', 0] },
    },
    { name: 'product view', data: { id: 7, price: null } },
  );
  /** Keys as a caller has them on screen. */
  const seenKeys = (digest: ShapeDigest, name: string, paths: string[]) => [
    {
      name,
      keys: paths.map((path) => {
        const key = keyOf(compareInventory({}, digest), name, path);
        return { path, types: key?.types ?? [] };
      }),
    },
  ];
  const pick = (...paths: string[]) => seenKeys(shapes, 'product view', paths);

  it('writes the picked keys with the types they were seen with, and nothing else', () => {
    expect(
      mergeObservedKeys({}, 'shop', pick('data.id', 'data.list.*.size')),
    ).toEqual({
      events: {
        product: {
          view: {
            properties: {
              data: {
                properties: {
                  id: { type: ['string', 'number'] },
                  list: { items: { properties: { size: { type: 'string' } } } },
                },
              },
            },
          },
        },
      },
    });
  });

  it('keeps every other keyword, entry and section, and never sets required', () => {
    const rule: Flow.ContractRule = {
      extend: 'default',
      description: 'Shop',
      ...dataRule(
        { id: { type: 'string', description: 'Ours', minLength: 1 }, sku: {} },
        ['sku'],
      ),
      schema: { required: ['user'] },
    };
    const cart = { add: { required: ['data'] } };
    const contract: Flow.Contract = {
      default: { events: { page: { view: { required: ['data'] } } } },
      shop: { ...rule, events: { ...rule.events, cart } },
    };
    const before = JSON.stringify(contract);
    const merged = mergeObservedKeys(contract, 'shop', pick('data.id'));

    expect(merged).toEqual({
      extend: 'default',
      description: 'Shop',
      ...dataRule(
        {
          id: {
            type: ['string', 'number'],
            description: 'Ours',
            minLength: 1,
          },
          sku: {},
        },
        ['sku'],
      ),
      events: {
        ...dataRule(
          {
            id: {
              type: ['string', 'number'],
              description: 'Ours',
              minLength: 1,
            },
            sku: {},
          },
          ['sku'],
        ).events,
        cart,
      },
      schema: { required: ['user'] },
    });
    expect(JSON.stringify(contract)).toBe(before);
  });

  const integer = { properties: { count: { type: 'integer' } } };
  it.each<[string, Flow.Contract]>([
    ['its own entry', { shop: dataRule(integer.properties) }],
    [
      'a wildcard',
      { shop: { events: { '*': { '*': { properties: { data: integer } } } } } },
    ],
    [
      'the whole-event schema',
      { shop: { schema: { properties: { data: integer } } } },
    ],
    [
      'the rule it extends',
      {
        default: dataRule(integer.properties),
        web: { extend: 'default' },
        shop: { extend: 'web', description: 'Shop' },
      },
    ],
  ])('keeps an integer declared by %s', (_, contract) => {
    const merged = mergeObservedKeys(contract, 'shop', pick('data.count'));

    expect(merged.events?.product.view).toMatchObject({
      properties: { data: { properties: { count: { type: 'integer' } } } },
    });
    expect(merged.extend).toBe(contract.shop.extend);
  });

  it('merges several events of one entity', () => {
    const keys = [
      { path: 'data.id', types: [{ type: 'string' as const, count: 1 }] },
    ];
    const merged = mergeObservedKeys({}, 'shop', [
      { name: 'product view', keys },
      { name: 'product add', keys },
    ]);
    const entry = {
      properties: { data: { properties: { id: { type: 'string' } } } },
    };

    expect(merged).toEqual({
      events: { product: { view: entry, add: entry } },
    });
  });

  it('writes only the own rule, not what it inherits', () => {
    expect(
      mergeObservedKeys(
        { default: dataRule({ id: {}, sku: {} }), shop: { extend: 'default' } },
        'shop',
        pick('data.id'),
      ),
    ).toEqual({
      extend: 'default',
      events: {
        product: {
          view: {
            properties: {
              data: { properties: { id: { type: ['string', 'number'] } } },
            },
          },
        },
      },
    });
  });

  it('copies annotations of the same event from the picked contract only', () => {
    const from: Flow.ContractRule = {
      events: {
        product: {
          view: {
            title: 'Product view',
            required: ['data'],
            properties: {
              data: {
                description: 'The product.',
                required: ['id'],
                properties: {
                  id: { type: 'string', description: 'Id', examples: ['a'] },
                  price: { type: 'number', description: 'Theirs', minimum: 0 },
                },
              },
            },
          },
        },
      },
    };
    const rule = dataRule({ price: { description: 'Ours' } });

    expect(
      mergeObservedKeys(
        { shop: rule },
        'shop',
        pick('data.id', 'data.price'),
        from,
      ).events?.product.view,
    ).toEqual({
      title: 'Product view',
      properties: {
        data: {
          type: 'object',
          properties: {
            id: {
              type: ['string', 'number'],
              description: 'Id',
              examples: ['a'],
            },
            price: { type: ['number', 'null'], description: 'Ours' },
          },
        },
      },
    });
    expect(
      JSON.stringify(mergeObservedKeys({}, 'shop', pick('data.id'))),
    ).not.toContain('description');
  });

  it.each<[string, Flow.Contract, string, string, string]>([
    [
      'the items of an array typed by position',
      { ...defaultContracts, shop: { extend: 'ecommerce' } },
      'product view',
      'context.test.*',
      'by position',
    ],
    ['a key without a seen type', {}, 'product view', 'data.a', 'no type'],
    ['a path of no event', {}, 'product view', '', 'no path'],
    ['a path past the sections', {}, 'product view', 'id', 'no path'],
    ['a path with a gap', {}, 'product view', 'data..id', 'no path'],
    ['a name that is a wildcard', {}, '* *', 'data', 'entity action'],
    ['a name without an action', {}, 'custom', 'data', 'entity action'],
  ])('refuses %s', (_, contract, name, path, reason) => {
    const types: KeyFacts['types'] =
      path === 'data.a' ? [] : [{ type: 'string', count: 1 }];

    expect(() =>
      mergeObservedKeys(contract, 'shop', [{ name, keys: [{ path, types }] }]),
    ).toThrow(reason);
  });

  it.each<[string, Flow.Contract]>([
    [
      'the whole-event schema it extends',
      {
        default: {
          schema: {
            properties: { data: { properties: { id: { type: 'string' } } } },
          },
        },
        shop: { extend: 'default' },
      },
    ],
    [
      'the values its own entry lists',
      { shop: dataRule({ id: { enum: ['a', 'b'] } }) },
    ],
    ['a constant', { shop: dataRule({ id: { const: 'a' } }) }],
  ])('refuses a type that %s excludes', (_, contract) => {
    const merge = (...ids: WalkerOS.Property[]) => {
      const digest = digestOf(
        ...ids.map((id) => ({ name: 'product view', data: { id } })),
      );
      return mergeObservedKeys(
        contract,
        'shop',
        seenKeys(digest, 'product view', ['data.id']),
      );
    };

    expect(() => merge('a', 5)).toThrow('allows other types only');
    expect(() => merge(5)).toThrow(
      'Cannot merge "data.id" of "product view" into the contract: another part of the contract allows other types only',
    );
    expect(merge('a').events?.product.view).toMatchObject({
      properties: { data: { properties: { id: { type: 'string' } } } },
    });
  });

  const reference = '$var.idSchema';
  const data = { properties: { data: reference } };
  const withId = (id: unknown) => dataRule({ id });
  it.each<[string, Flow.Contract]>([
    ['its own entry', { shop: { events: { product: { view: data } } } }],
    ['a wildcard entry', { shop: { events: { product: { '*': data } } } }],
    ['the whole-event schema', { shop: { schema: data } }],
    [
      'the rule it extends',
      {
        default: { events: { '*': { view: data } } },
        web: { extend: 'default' },
        shop: { extend: 'web', ...withId({ type: 'string' }) },
      },
    ],
    ['the key itself', { shop: withId(reference) }],
    ['its type', { shop: withId({ type: reference, minLength: 1 }) }],
    [
      'the properties',
      {
        shop: {
          events: {
            product: {
              view: { properties: { data: { properties: reference } } },
            },
          },
        },
      },
    ],
    [
      'a combined schema',
      { shop: { events: { product: { view: { allOf: [reference] } } } } },
    ],
  ])('refuses a key where a reference stands for %s', (_, contract) => {
    const before = JSON.stringify(contract);

    expect(() => mergeObservedKeys(contract, 'shop', pick('data.id'))).toThrow(
      'Cannot merge "data.id" of "product view" into the contract: the reference "$var.idSchema" is on its way, edit what it refers to',
    );
    expect(JSON.stringify(contract)).toBe(before);
  });

  it('refuses the items of a list a reference stands for', () => {
    const contract = { shop: dataRule({ list: { items: reference } }) };

    expect(() =>
      mergeObservedKeys(contract, 'shop', pick('data.list.*.size')),
    ).toThrow(reference);
  });

  it('merges a key beside a reference and keeps the reference', () => {
    const contract = { shop: { events: { product: { view: data } } } };

    expect(
      mergeObservedKeys(contract, 'shop', pick('context.test')).events?.product
        .view,
    ).toEqual({
      properties: {
        data: reference,
        context: { properties: { test: { type: 'array' } } },
      },
    });
  });

  it('refuses items of which none could be the one a list contains', () => {
    const contract = { ...defaultContracts, shop: { extend: 'ecommerce' } };
    const merge = (...ids: WalkerOS.Property[]) => {
      const nested = ids.map((id) => ({ entity: 'product', data: { id } }));
      const digest = digestOf({ name: 'order complete', nested });
      return mergeObservedKeys(
        contract,
        'shop',
        seenKeys(digest, 'order complete', ['nested.*.data.id']),
      );
    };

    expect(() => merge(true)).toThrow('allows other types only');
    expect(merge(true, 'a').events?.order.complete).toMatchObject({
      properties: {
        nested: {
          items: {
            properties: {
              data: { properties: { id: { type: ['string', 'boolean'] } } },
            },
          },
        },
      },
    });
  });
});
