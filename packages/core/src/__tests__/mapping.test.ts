import type { Mapping, WalkerOS } from '../types';
import * as core from '..';
import { resolveMappingValue } from '../mappingValue';
import { createMockCollector } from './helpers/mocks';

const {
  createEvent,
  createMappingRoot,
  getEvent,
  getMappingEvent,
  getMappingValue,
  isObject,
  isString,
} = core;

describe('getMappingEvent', () => {
  test('basic', async () => {
    const pageViewConfig = { name: 'page_view' };

    expect(
      await getMappingEvent(
        { name: 'page view' },
        { page: { view: pageViewConfig } },
      ),
    ).toStrictEqual({
      eventMapping: pageViewConfig,
      mappingKey: 'page view',
    });
  });

  test('asterisk', async () => {
    const entityAsterisksConfig = { name: 'entity_*' };
    expect(
      await getMappingEvent(
        { name: 'page random' },
        { page: { '*': entityAsterisksConfig } },
      ),
    ).toStrictEqual({
      eventMapping: entityAsterisksConfig,
      mappingKey: 'page *',
    });

    const asterisksActionConfig = { name: '*_view' };
    expect(
      await getMappingEvent(
        { name: 'random view' },
        { '*': { view: asterisksActionConfig } },
      ),
    ).toStrictEqual({
      eventMapping: asterisksActionConfig,
      mappingKey: '* view',
    });

    const mapping = {
      '*': {
        '*': { name: 'asterisk' },
        action: { name: 'action' },
      },
      foo: { '*': { name: 'foo_asterisk' } },
      bar: { baz: { name: 'irrelevant' } },
    };

    expect(
      await getMappingEvent({ name: 'not existing' }, mapping),
    ).toStrictEqual({
      eventMapping: { name: 'asterisk' },
      mappingKey: '* *',
    });

    expect(
      await getMappingEvent({ name: 'asterisk action' }, mapping),
    ).toStrictEqual({
      eventMapping: { name: 'action' },
      mappingKey: '* action',
    });

    expect(
      await getMappingEvent({ name: 'foo something' }, mapping),
    ).toStrictEqual({
      eventMapping: { name: 'foo_asterisk' },
      mappingKey: 'foo *',
    });

    expect(
      await getMappingEvent({ name: 'bar something' }, mapping),
    ).toStrictEqual({
      eventMapping: { name: 'asterisk' },
      mappingKey: '* *',
    });
  });

  test('tries entity action, entity *, * action, * * in that order (E22)', async () => {
    const R: Mapping.Rule = { name: 'r' };
    expect(
      await getMappingEvent(
        { name: 'product click' },
        { product: { view: {} }, '*': { click: R } },
      ),
    ).toStrictEqual({ eventMapping: R, mappingKey: '* click' });

    const failing = jest.fn(() => false);
    const S: Mapping.Rule = { name: 's' };
    const T: Mapping.Rule = { name: 't' };
    expect(
      await getMappingEvent(
        { name: 'product click' },
        {
          product: { click: { condition: failing }, '*': S },
          '*': { '*': T },
        },
      ),
    ).toStrictEqual({ eventMapping: S, mappingKey: 'product *' });
    expect(failing).toHaveBeenCalledTimes(1);

    // A tier whose async conditions all fail falls through as well, and
    // every condition runs once.
    const gated = jest.fn(async () => false);
    const actionWildcard: Mapping.Rule = { name: 'action' };
    expect(
      await getMappingEvent(
        { name: 'product click' },
        {
          product: { click: { condition: gated }, '*': { condition: gated } },
          '*': { click: actionWildcard, '*': T },
        },
      ),
    ).toStrictEqual({ eventMapping: actionWildcard, mappingKey: '* click' });
    expect(gated).toHaveBeenCalledTimes(2);
  });

  test('an unmatched * * rule runs its condition once', async () => {
    const condition = jest.fn(() => false);
    const mapping: Mapping.Rules = { '*': { '*': { condition } } };

    // The lookup resolves to * * itself, so the * * fallback has nothing new.
    expect(
      await getMappingEvent({ name: 'order complete' }, mapping),
    ).toStrictEqual({ eventMapping: undefined, mappingKey: '' });
    expect(condition).toHaveBeenCalledTimes(1);

    // A specific entity without a match still falls back to * *.
    condition.mockClear();
    const fallback = await getMappingEvent(
      { name: 'order complete' },
      { order: { complete: { condition } }, '*': { '*': { condition } } },
    );
    expect(fallback.eventMapping).toBeUndefined();
    expect(condition).toHaveBeenCalledTimes(2);
  });

  test('condition', async () => {
    const mapping: Mapping.Rules = {
      order: {
        complete: [
          {
            condition: (event) =>
              isObject(event) &&
              isObject(event.globals) &&
              event.globals.env === 'prod',
            ignore: true,
          },
          {
            name: 'purchase',
          },
        ],
      },
    };

    expect(
      await getMappingEvent({ name: 'order complete' }, mapping),
    ).toStrictEqual({
      eventMapping: (mapping.order!.complete as Array<Mapping.Rule>)[1],
      mappingKey: 'order complete',
    });

    expect(
      await getMappingEvent(
        { name: 'order complete', globals: { env: 'prod' } },
        mapping,
      ),
    ).toStrictEqual({
      eventMapping: (mapping.order!.complete as Array<Mapping.Rule>)[0],
      mappingKey: 'order complete',
    });
  });

  test('rule-level condition receives (event, context)', async () => {
    const collector = createMockCollector();
    const mockCondition = jest.fn(() => true);
    const event = { name: 'order complete' } as WalkerOS.PartialEvent;
    const mapping: Mapping.Rules = {
      order: { complete: { condition: mockCondition, name: 'purchase' } },
    };

    await getMappingEvent(event, mapping, collector);

    expect(mockCondition).toHaveBeenCalledWith(
      event,
      expect.objectContaining({
        event,
        mapping: expect.objectContaining({ name: 'purchase' }),
        collector,
        logger: collector.logger,
      }),
    );
  });

  describe('async rule conditions', () => {
    const event = { name: 'order complete' };

    test('an async false is no match: the next rule wins', async () => {
      const collector = createMockCollector();
      const fallback: Mapping.Rule = { name: 'fallback' };
      const mapping: Mapping.Rules = {
        order: {
          complete: [{ condition: async () => false, name: 'gated' }, fallback],
        },
      };

      const result = await getMappingEvent(event, mapping, collector);
      expect(result.eventMapping).toBe(fallback);
    });

    test('rules are awaited in order: an async true beats a later sync true', async () => {
      const collector = createMockCollector();
      const later = jest.fn(() => true);
      const first: Mapping.Rule = {
        condition: () => Promise.resolve().then(() => true),
        name: 'first',
      };
      const mapping: Mapping.Rules = {
        order: { complete: [first, { condition: later, name: 'later' }] },
      };

      const result = await getMappingEvent(event, mapping, collector);
      expect(result).toStrictEqual({
        eventMapping: first,
        mappingKey: 'order complete',
      });
      expect(later).not.toHaveBeenCalled();
    });

    const boom = new Error('boom');
    const throwing: Array<[string, Mapping.Condition]> = [
      [
        'sync',
        () => {
          throw boom;
        },
      ],
      [
        'async',
        async () => {
          throw boom;
        },
      ],
    ];

    test.each(throwing)(
      'a %s throwing condition fails the event instead of falling through',
      async (_, condition) => {
        const collector = createMockCollector();
        const fallback: Mapping.Rule = { name: 'fallback' };
        const mapping: Mapping.Rules = {
          order: { complete: [{ condition, name: 'broken' }, fallback] },
        };

        const failure = await getMappingEvent(event, mapping, collector).then(
          () => undefined,
          (err: unknown) => err,
        );
        expect(failure).toBeInstanceOf(core.StepError);
        expect(failure).toMatchObject({
          code: 'mapping',
          retryable: false,
          message: 'mapping rule condition failed at "order complete": boom',
        });
        // The caller reports the failed event; the lookup logs nothing.
        expect(collector.logger.error).not.toHaveBeenCalled();
      },
    );

    test('without async conditions, resolution adds no ticks', async () => {
      // A mapped call (sync condition, then a condition-less rule) settles in
      // the same tick as an unmapped one started after it, so a mapped
      // destination is never overtaken by an unmapped sibling.
      const collector = createMockCollector();
      const order: string[] = [];
      const mapping: Mapping.Rules = {
        order: {
          complete: [{ condition: () => false }, { name: 'purchase' }],
        },
      };

      await Promise.all([
        getMappingEvent(event, mapping, collector).then(() =>
          order.push('mapped'),
        ),
        getMappingEvent(event, undefined, collector).then(() =>
          order.push('unmapped'),
        ),
      ]);
      expect(order).toEqual(['mapped', 'unmapped']);
    });

    const fatal: Array<[string, Mapping.Condition]> = [
      [
        'sync',
        () => {
          throw new core.FatalError('stop');
        },
      ],
      [
        'async',
        async () => {
          throw new core.FatalError('stop');
        },
      ],
    ];

    test.each(fatal)(
      'a %s FatalError in a condition propagates',
      async (_, condition) => {
        const collector = createMockCollector();
        const mapping: Mapping.Rules = {
          order: { complete: [{ condition }, { name: 'fallback' }] },
        };

        await expect(
          getMappingEvent(event, mapping, collector),
        ).rejects.toThrow(core.FatalError);
        expect(collector.logger.error).not.toHaveBeenCalled();
      },
    );

    test('a sync false, then an async condition, is resolved in order', async () => {
      const collector = createMockCollector();
      const asyncRule: Mapping.Rule = {
        condition: async () => true,
        name: 'async',
      };
      const mapping: Mapping.Rules = {
        order: {
          complete: [
            { condition: () => false, name: 'sync' },
            asyncRule,
            { name: 'fallback' },
          ],
        },
      };

      const result = await getMappingEvent(event, mapping, collector);
      expect(result).toStrictEqual({
        eventMapping: asyncRule,
        mappingKey: 'order complete',
      });
    });

    test('without a collector a condition is awaited and a throw propagates', async () => {
      const fallback: Mapping.Rule = { name: 'fallback' };
      const gated: Mapping.Rules = {
        order: {
          complete: [{ condition: async () => false, name: 'gated' }, fallback],
        },
      };
      expect((await getMappingEvent(event, gated)).eventMapping).toBe(fallback);

      const broken: Mapping.Rules = {
        order: {
          complete: {
            condition: async () => {
              throw new Error('boom');
            },
          },
        },
      };
      await expect(getMappingEvent(event, broken)).rejects.toThrow('boom');
    });
  });
});

describe('getMappingValue', () => {
  test('string', async () => {
    const event = createEvent();
    const collector = createMockCollector();
    expect(await getMappingValue(event, 'timing', { collector })).toBe(
      event.timing,
    );
    expect(await getMappingValue(event, 'data', { collector })).toBe(
      event.data,
    );
    expect(await getMappingValue(event, 'data.string', { collector })).toBe(
      event.data.string,
    );
    expect(await getMappingValue(event, 'context.dev.0', { collector })).toBe(
      event.context.dev![0],
    );
    expect(await getMappingValue(event, 'globals.lang', { collector })).toBe(
      event.globals.lang,
    );
  });

  test('nested', async () => {
    const event = createEvent();
    const collector = createMockCollector();
    expect(
      await getMappingValue(event, 'nested.0.data.is', { collector }),
    ).toBe(event.nested[0].data.is);
    expect(
      await getMappingValue(event, 'nested.*.data.is', { collector }),
    ).toStrictEqual([event.nested[0].data.is]);

    function getNested(data: WalkerOS.Properties) {
      return {
        entity: 'child',
        data,
        nested: [],
        context: { element: ['child', 0] },
      } as WalkerOS.Entity;
    }
    const nested = [
      getNested({ a: 'foo' }),
      getNested({}),
      getNested({ a: 'bar' }),
    ];
    expect(
      await getMappingValue(
        { nested } as WalkerOS.Event,
        {
          key: 'nested.*.data.a',
        },
        { collector },
      ),
    ).toStrictEqual(['foo', undefined, 'bar']);
  });

  test('key default', async () => {
    const event = createEvent();
    const collector = createMockCollector();

    expect(
      await getMappingValue(
        event,
        { key: 'data.string', value: 'static' },
        { collector },
      ),
    ).toBe(event.data.string);

    expect(
      await getMappingValue(
        event,
        {
          key: 'does.not.exist',
          value: 'fallback',
        },
        { collector },
      ),
    ).toBe('fallback');

    expect(
      await getMappingValue(event, { value: 'static' }, { collector }),
    ).toBe('static');
  });

  test('value', async () => {
    const collector = createMockCollector();
    expect(await getMappingValue({}, { value: 'static' }, { collector })).toBe(
      'static',
    );
    expect(await getMappingValue({}, { value: 0 }, { collector })).toBe(0);
    expect(await getMappingValue({}, { value: false }, { collector })).toBe(
      false,
    );
  });

  test('empty', async () => {
    const collector = createMockCollector();
    expect(
      await getMappingValue(
        createEvent(),
        {
          map: {
            set: { set: [{}] },
            map: {},
            loop: [],
          },
        },
        { collector },
      ),
    ).toEqual({ map: undefined, set: [undefined], loop: undefined });
  });

  test('false', async () => {
    const collector = createMockCollector();
    expect(
      await getMappingValue(createEvent(), 'data.array.2', { collector }),
    ).toBe(false);
  });

  test('fn', async () => {
    const pageView = createEvent({ name: 'page view' });
    const pageClick = createEvent({ name: 'page click' });
    const collector = createMockCollector();

    const mockFn = jest.fn((value) => {
      if (isObject(value) && value.name === 'page view') return 'foo';
      return 'bar';
    });

    expect(
      await getMappingValue(
        pageView,
        { fn: mockFn },
        { collector, event: pageView },
      ),
    ).toBe('foo');
    expect(
      await getMappingValue(
        pageClick,
        { fn: mockFn },
        { collector, event: pageClick },
      ),
    ).toBe('bar');
    expect(mockFn).toHaveBeenCalledTimes(2);

    await getMappingValue(
      pageClick,
      { fn: mockFn },
      { collector, event: pageClick },
    );
    expect(mockFn).toHaveBeenLastCalledWith(
      expect.any(Object),
      expect.objectContaining({
        event: pageClick,
        mapping: { fn: mockFn },
        collector,
        logger: collector.logger,
        consent: pageClick.consent,
      }),
    );
  });

  test('loop', async () => {
    const event = getEvent('order complete');
    const collector = createMockCollector();

    expect(
      await getMappingValue(
        event,
        {
          loop: [
            'nested',
            {
              condition: (entity) =>
                isObject(entity) && entity.entity === 'product',
              key: 'data.name',
            },
          ],
        },
        { collector },
      ),
    ).toStrictEqual([event.nested[0].data.name, event.nested[1].data.name]);

    expect(
      await getMappingValue(
        event,
        {
          loop: [
            'this',
            {
              key: 'name',
            },
          ],
        },
        { collector },
      ),
    ).toStrictEqual([event.name]);
  });

  test('set', async () => {
    const event = getEvent('order complete');
    const collector = createMockCollector();

    expect(
      await getMappingValue(
        event,
        {
          set: ['name', 'data', { value: 'static' }, { fn: () => 'fn' }],
        },
        { collector },
      ),
    ).toStrictEqual(['order complete', event.data, 'static', 'fn']);
  });

  test('map', async () => {
    const event = createEvent();
    const collector = createMockCollector();

    expect(
      await getMappingValue(
        event,
        {
          map: {
            foo: 'data.string',
            bar: { value: 'bar' },
            data: {
              map: {
                recursive: { value: true },
              },
            },
          },
        },
        { collector },
      ),
    ).toStrictEqual({
      foo: event.data.string,
      bar: 'bar',
      data: { recursive: true },
    });
  });

  test('validate', async () => {
    const event = createEvent();
    const collector = createMockCollector();
    const mockValidate = jest.fn(isString);

    // validation passed
    expect(
      await getMappingValue(
        event,
        {
          key: 'data.string',
          validate: mockValidate,
        },
        { collector },
      ),
    ).toBe(event.data.string);

    // validation failed
    expect(
      await getMappingValue(
        event,
        {
          key: 'data.number',
          validate: mockValidate,
        },
        { collector },
      ),
    ).toBeUndefined();

    // Use value as a fallback
    expect(
      await getMappingValue(
        event,
        {
          key: 'data.number',
          validate: mockValidate,
          value: 'fallback',
        },
        { collector },
      ),
    ).toBe('fallback');
  });

  test('values', async () => {
    const collector = createMockCollector();
    expect(
      await getMappingValue(
        { arr: [1, 'foo', false] },
        {
          loop: [
            'arr',
            {
              fn: (i: unknown) => {
                return i;
              },
            },
          ],
        },
        { collector },
      ),
    ).toStrictEqual([1, 'foo', false]);

    expect(
      await getMappingValue('string', undefined, { collector }),
    ).toBeUndefined();
  });

  test('consent', async () => {
    const collector = createMockCollector({
      consent: { collectorLevel: true },
    });

    expect(collector.consent.collectorLevel).toBeTruthy();

    // Denied
    expect(
      await getMappingValue(
        { foo: 'bar' },
        {
          key: 'foo',
          consent: { notGranted: true },
        },
        { collector },
      ),
    ).toBeUndefined();

    // eventsLevel
    expect(
      await getMappingValue(
        { foo: 'bar', consent: { eventLevel: true } },
        {
          key: 'foo',
          consent: { eventLevel: true },
        },
        { collector },
      ),
    ).toBe('bar');

    // optionsLevel
    expect(
      await getMappingValue(
        { foo: 'bar' },
        { key: 'foo', consent: { optionsLevel: true } },
        { collector, consent: { optionsLevel: true } },
      ),
    ).toBe('bar');

    // collectorLevel
    expect(
      await getMappingValue(
        { foo: 'bar' },
        {
          key: 'foo',
          consent: { collectorLevel: true },
        },
        { collector },
      ),
    ).toBe('bar');

    // eventsLevel override optionsLevel
    expect(
      await getMappingValue(
        { foo: 'bar', consent: { eventLevel: false } },
        { key: 'foo', consent: { eventLevel: true } },
        { collector },
      ),
    ).toBeUndefined();

    // eventLevel overrides collectorLevel
    expect(
      await getMappingValue(
        { foo: 'bar', consent: { collectorLevel: false } },
        {
          key: 'foo',
          consent: { collectorLevel: true },
        },
        { collector },
      ),
    ).toBeUndefined();

    // optionsLevel overrides collectorLevel
    expect(
      await getMappingValue(
        { foo: 'bar' },
        { key: 'foo', consent: { collectorLevel: true } },
        { collector, consent: { optionsLevel: false } },
      ),
    ).toBeUndefined();
  });

  test('condition', async () => {
    const collector = createMockCollector();
    const mockCondition = jest.fn((event) => {
      return event.name === 'page view';
    });

    // Condition met
    expect(
      await getMappingValue(
        createEvent({ name: 'page view' }),
        {
          key: 'data.string',
          condition: mockCondition,
        },
        { collector },
      ),
    ).toEqual(expect.any(String));

    // Condition not met
    expect(
      await getMappingValue(
        createEvent(),
        {
          key: 'data.string',
          condition: mockCondition,
          value: 'fallback', // Should not be used
        },
        { collector },
      ),
    ).toBeUndefined();
  });

  test('mapping array', async () => {
    const event = createEvent();
    const collector = createMockCollector();
    const mockFn = jest.fn();

    const mappings = [
      {
        condition: (event: unknown) =>
          isObject(event) && 'event' in event && event.event === 'no pe',
      },
      'non.existing.key',
      { key: 'data.string' },
      { fn: mockFn },
    ];

    expect(await getMappingValue(event, mappings, { collector })).toBe(
      event.data.string,
    );
    expect(mockFn).not.toHaveBeenCalled();
  });

  test('callbacks receive (value, context)', async () => {
    const event = createEvent({ name: 'page view' });
    const collector = createMockCollector();

    const mockFn = jest.fn(
      (value, ctx) => `${String(value)}:${ctx.event.name}`,
    );
    await getMappingValue(event, { fn: mockFn }, { collector, event });
    expect(mockFn).toHaveBeenCalledWith(
      event,
      expect.objectContaining({
        event,
        mapping: { fn: mockFn },
        collector,
        logger: collector.logger,
      }),
    );

    const mockCond = jest.fn((value, ctx) => ctx.consent?.functional === true);
    await getMappingValue(
      { ...event, consent: { functional: true } },
      { key: 'data.string', condition: mockCond },
      { collector, event },
    );
    expect(mockCond).toHaveBeenLastCalledWith(
      expect.any(Object),
      expect.objectContaining({
        collector,
        logger: collector.logger,
        consent: { functional: true },
      }),
    );

    const mockVal = jest.fn((value, ctx) => typeof value === 'string');
    await getMappingValue(
      event,
      { key: 'data.string', validate: mockVal },
      { collector, event },
    );
    expect(mockVal).toHaveBeenCalledWith(
      expect.any(String),
      expect.objectContaining({
        collector,
        logger: collector.logger,
        mapping: expect.any(Object),
      }),
    );
  });

  test('an untyped caller without a collector gets a clear error', async () => {
    // Reflect.apply calls it the way JavaScript can, past the required type.
    const message = 'getMappingValue: context.collector is required';
    await expect(
      Reflect.apply(getMappingValue, undefined, ['any', { key: 'data.x' }, {}]),
    ).rejects.toThrow(message);
    await expect(
      Reflect.apply(getMappingValue, undefined, ['any', { key: 'data.x' }]),
    ).rejects.toThrow(message);
  });

  test('error functions', async () => {
    const collector = createMockCollector();
    const mockErrorFn = jest.fn(() => {
      throw new Error('test');
    });

    expect(
      await getMappingValue(createEvent(), { fn: mockErrorFn }, { collector }),
    ).toBeUndefined();
    expect(
      await getMappingValue(
        createEvent(),
        { condition: mockErrorFn },
        { collector },
      ),
    ).toBeUndefined();
    expect(
      await getMappingValue(
        createEvent(),
        { validate: mockErrorFn },
        { collector },
      ),
    ).toBeUndefined();
  });
});

describe('one producer per value', () => {
  const source = { data: { path: '/toezicht', list: [{ id: 1 }, { id: 2 }] } };
  const collector = createMockCollector();
  const resolve = (mapping: Mapping.Value) =>
    getMappingValue(source, mapping, { collector });

  const winners: Array<[string, Mapping.Value, unknown]> = [
    [
      'map beats key',
      { key: 'data.path', map: { fromMap: 'data.path' } },
      { fromMap: '/toezicht' },
    ],
    ['set beats key', { key: 'data.path', set: ['data.path'] }, ['/toezicht']],
    ['key beats fn', { key: 'data.path', fn: () => 'FN_WON' }, '/toezicht'],
    [
      'map beats fn',
      { fn: () => 'FN_WON', map: { fromMap: 'data.path' } },
      { fromMap: '/toezicht' },
    ],
    ['key alone', { key: 'data.path' }, '/toezicht'],
    ['fn alone', { fn: () => 'FN_WON' }, 'FN_WON'],
    [
      'value is the fallback',
      { key: 'data.nope', value: 'FALLBACK' },
      'FALLBACK',
    ],
    [
      'loop beats key and loops the source scope',
      { key: 'data.list', loop: ['data.list', { key: 'id' }] },
      [1, 2],
    ],
  ];
  test.each(winners)('%s', async (_, mapping, expected) => {
    expect(await resolve(mapping)).toEqual(expected);
  });

  test('a fn next to a key never runs', async () => {
    const fn = jest.fn(() => 'FN_WON');
    await resolve({ key: 'data.path', fn });
    expect(fn).not.toHaveBeenCalled();
  });

  test('fn alone receives the root', async () => {
    const fn = jest.fn(() => 'x');
    await resolve({ fn });
    expect(fn).toHaveBeenCalledWith(source, expect.anything());
  });

  test('condition sees the root and validate sees the produced value', async () => {
    const condition = jest.fn(() => true);
    const validate = jest.fn(() => true);
    await resolve({ key: 'data.path', condition, validate });
    expect(condition).toHaveBeenCalledWith(source, expect.anything());
    expect(validate).toHaveBeenCalledWith('/toezicht', expect.anything());
  });

  const nonList: Array<[string, Mapping.Value, unknown]> = [
    ['loop alone', { loop: ['data.path', { key: 'x' }] }, undefined],
    [
      'key with loop',
      { key: 'data.path', loop: ['data.path', { key: 'x' }] },
      undefined,
    ],
    [
      'loop with a value fallback',
      { loop: ['data.path', { key: 'x' }], value: 'FB' },
      'FB',
    ],
  ];
  test.each(nonList)(
    'a loop over a non-list yields the fallback: %s',
    async (_, mapping, expected) => {
      expect(await resolve(mapping)).toEqual(expected);
    },
  );
});

describe('processEventMapping', () => {
  const { processEventMapping } = require('..');

  const mockCollector = createMockCollector({ consent: {} });

  test('config-level policy', async () => {
    const event = { name: 'page view', data: { title: 'Home' } };
    const config = {
      policy: {
        'data.normalized': { value: true },
        'data.title': {
          fn: (e: unknown) =>
            isObject(e) && isObject(e.data) && isString(e.data.title)
              ? e.data.title.toUpperCase()
              : undefined,
        },
      },
    };

    const result = await processEventMapping(event, config, mockCollector);

    expect(result.event.data.normalized).toBe(true);
    expect(result.event.data.title).toBe('HOME');
    expect(result.ignore).toBe(false);
  });

  test('event-level policy', async () => {
    const event = { name: 'product view', data: { id: 'P123' } };
    const config = {
      mapping: {
        product: {
          view: {
            policy: {
              'data.tracked': { value: true },
              'data.id': {
                fn: (e: unknown) =>
                  isObject(e) && isObject(e.data) && isString(e.data.id)
                    ? `PRODUCT_${e.data.id}`
                    : undefined,
              },
            },
          },
        },
      },
    };

    const result = await processEventMapping(event, config, mockCollector);

    expect(result.event.data.tracked).toBe(true);
    expect(result.event.data.id).toBe('PRODUCT_P123');
    expect(result.ignore).toBe(false);
  });

  test('config-level policy applied before event-level policy', async () => {
    const event = {
      name: 'order complete',
      data: { value: 100 },
    };

    const config = {
      policy: {
        'data.configLevel': { value: 'config' },
        'data.value': {
          fn: (e: unknown) =>
            isObject(e) && isObject(e.data) && typeof e.data.value === 'number'
              ? e.data.value * 2
              : undefined,
        },
      },
      mapping: {
        order: {
          complete: {
            policy: {
              'data.eventLevel': { value: 'event' },
              'data.value': {
                fn: (e: unknown) =>
                  isObject(e) &&
                  isObject(e.data) &&
                  typeof e.data.value === 'number'
                    ? e.data.value + 50
                    : undefined,
              },
            },
          },
        },
      },
    };

    const result = await processEventMapping(event, config, mockCollector);

    // Config policy runs first: 100 * 2 = 200
    // Event policy runs second: 200 + 50 = 250
    expect(result.event.data.value).toBe(250);
    expect(result.event.data.configLevel).toBe('config');
    expect(result.event.data.eventLevel).toBe('event');
  });

  test('event-level policy with wildcard mapping', async () => {
    const event = { name: 'product click', data: {} };
    const config = {
      mapping: {
        product: {
          '*': {
            policy: {
              'data.wildcardApplied': { value: true },
            },
          },
        },
      },
    };

    const result = await processEventMapping(event, config, mockCollector);

    expect(result.event.data.wildcardApplied).toBe(true);
  });

  test('event-level policy with conditional mapping', async () => {
    const highValueEvent = {
      name: 'order complete',
      data: { value: 100 },
    };
    const lowValueEvent = {
      name: 'order complete',
      data: { value: 10 },
    };

    const config = {
      mapping: {
        order: {
          complete: [
            {
              condition: (event: unknown) =>
                isObject(event) &&
                isObject(event.data) &&
                typeof event.data.value === 'number' &&
                event.data.value > 50,
              policy: {
                'data.tier': { value: 'premium' },
              },
            },
            {
              policy: {
                'data.tier': { value: 'standard' },
              },
            },
          ],
        },
      },
    };

    const highResult = await processEventMapping(
      highValueEvent,
      config,
      mockCollector,
    );
    const lowResult = await processEventMapping(
      lowValueEvent,
      config,
      mockCollector,
    );

    expect(highResult.event.data.tier).toBe('premium');
    expect(lowResult.event.data.tier).toBe('standard');
  });

  test('policy does not interfere with name override and ignore', async () => {
    const event = { name: 'product view', data: {} };
    const config = {
      policy: {
        'data.configModified': { value: true },
      },
      mapping: {
        product: {
          view: {
            name: 'product_viewed',
            policy: {
              'data.eventModified': { value: true },
            },
          },
        },
      },
    };

    const result = await processEventMapping(event, config, mockCollector);

    // Policies should be applied
    expect(result.event.data.configModified).toBe(true);
    expect(result.event.data.eventModified).toBe(true);

    // Name should be overridden (happens after policy)
    expect(result.event.name).toBe('product_viewed');

    // Should not be ignored
    expect(result.ignore).toBe(false);
  });

  test('event-level policy with ignore flag', async () => {
    const event = { name: 'test event', data: {} };
    const config = {
      mapping: {
        test: {
          event: {
            ignore: true,
            policy: {
              'data.modified': { value: true },
            },
          },
        },
      },
    };

    const result = await processEventMapping(event, config, mockCollector);

    // Policy should still be applied before ignore
    expect(result.event.data.modified).toBe(true);

    // Event should be ignored
    expect(result.ignore).toBe(true);
  });

  test('a policy rule resolving to nothing leaves no own key', async () => {
    const event = { name: 'page view', data: { title: 'Home' } };
    const config = { policy: { 'data.referrer': { key: 'data.referrer' } } };

    const result = await processEventMapping(event, config, mockCollector);

    expect('referrer' in result.event.data).toBe(false);
  });

  test('a denied consent-gated policy rule removes the existing value', async () => {
    const event = { name: 'page view', user: { email: 'a@example.com' } };
    const config = {
      policy: {
        'user.email': { key: 'user.email', consent: { marketing: true } },
      },
    };

    const result = await processEventMapping(event, config, mockCollector);

    expect('email' in result.event.user).toBe(false);
  });

  test('policy with no mapping rules', async () => {
    const event = { name: 'unmapped event', data: {} };
    const config = {
      policy: {
        'data.modified': { value: true },
      },
    };

    const result = await processEventMapping(event, config, mockCollector);

    expect(result.event.data.modified).toBe(true);
    expect(result.eventMapping).toBeUndefined();
    expect(result.ignore).toBe(false);
  });

  test('event-level policy modifies event before data transformation', async () => {
    const event = {
      name: 'user login',
      user: { email: 'john@example.com' },
    };

    const config = {
      mapping: {
        user: {
          login: {
            policy: {
              'user.email': {
                fn: (e: unknown) =>
                  isObject(e) && isObject(e.user) && isString(e.user.email)
                    ? e.user.email.toLowerCase()
                    : undefined,
              },
            },
            data: {
              map: {
                email: 'user.email',
              },
            },
          },
        },
      },
    };

    const result = await processEventMapping(event, config, mockCollector);

    // Policy modifies the event
    expect(result.event.user.email).toBe('john@example.com');

    // Data transformation uses the modified event
    expect(result.data).toEqual({ email: 'john@example.com' });
  });

  test("merges an object at one key of config data and the rule's data, the rule's keys winning", async () => {
    // Title case of capi-user-data-precedence-flips: a rule that maps only
    // user_data.em keeps config data's user_data.fbp.
    const event = {
      name: 'order complete',
      user: { id: 'us3r', email: 'person@example.com' },
    };
    const userData = (rule: Mapping.Rule) => ({
      data: {
        map: {
          user_data: {
            map: { fbp: { value: 'c' }, external_id: 'user.id' },
          },
          currency: { value: 'EUR' },
        },
      },
      mapping: { order: { complete: rule } },
    });
    const rule = {
      data: {
        map: {
          user_data: {
            map: { em: 'user.email', external_id: { value: 'r' } },
          },
          currency: { value: 'USD' },
        },
      },
    };

    const merged = await processEventMapping(
      event,
      userData(rule),
      mockCollector,
    );
    const removed = await processEventMapping(
      event,
      userData({ ...rule, remove: ['user_data.fbp'] }),
      mockCollector,
    );

    expect(merged.data).toEqual({
      user_data: { fbp: 'c', external_id: 'r', em: 'person@example.com' },
      currency: 'USD',
    });
    expect(removed.data).toEqual({
      user_data: { external_id: 'r', em: 'person@example.com' },
      currency: 'USD',
    });
  });

  describe('silent flag', () => {
    test('returns silent: false when rule has no silent flag', async () => {
      const result = await processEventMapping(
        { name: 'user login', data: {} },
        { mapping: { user: { login: { settings: {} } } } },
        mockCollector,
      );
      expect(result.silent).toBe(false);
      expect(result.ignore).toBe(false);
    });

    test('returns silent: true when rule has silent: true', async () => {
      const result = await processEventMapping(
        { name: 'user login', data: {} },
        { mapping: { user: { login: { silent: true, settings: {} } } } },
        mockCollector,
      );
      expect(result.silent).toBe(true);
      expect(result.ignore).toBe(false);
    });

    test('ignore wins over silent when both set, but silent still reported', async () => {
      const result = await processEventMapping(
        { name: 'user login', data: {} },
        { mapping: { user: { login: { ignore: true, silent: true } } } },
        mockCollector,
      );
      expect(result.ignore).toBe(true);
      expect(result.silent).toBe(true);
    });

    test('silent: false when no matching rule', async () => {
      const result = await processEventMapping(
        { name: 'user login', data: {} },
        { mapping: {} },
        mockCollector,
      );
      expect(result.silent).toBe(false);
      expect(result.ignore).toBe(false);
    });

    test('exposes silent on processEventMapping result, not skip', async () => {
      const result = await processEventMapping(
        { name: 'user login', data: {} },
        { mapping: { user: { login: { silent: true } } } },
        mockCollector,
      );
      expect('skip' in result).toBe(false);
      expect(result.silent).toBe(true);
    });
  });

  test('remove strips paths from produced data after evaluation', async () => {
    const event = {
      name: 'order complete',
      data: { value: 42, currency: 'EUR' },
    };
    const config = {
      mapping: {
        order: {
          complete: {
            data: {
              map: {
                value: 'data.value',
                currency: 'data.currency',
              },
            },
            remove: ['currency'],
          },
        },
      },
    };

    const result = await processEventMapping(event, config, mockCollector);

    expect(result.data).toEqual({ value: 42 });
  });
});

describe('resolveMappingValue', () => {
  const collector = createMockCollector();

  test('stays package-internal', () => {
    expect('resolveMappingValue' in core).toBe(false);
  });

  test('runs for an undefined source, so a fallback applies', async () => {
    expect(
      await resolveMappingValue(
        undefined,
        { key: 'segment', value: 'unknown' },
        { collector },
      ),
    ).toBe('unknown');
  });

  test('a map entry fallback applies on an undefined source', async () => {
    expect(
      await resolveMappingValue(
        undefined,
        { map: { segment: { key: 'segment', value: 'unknown' }, ltv: 'ltv' } },
        { collector },
      ),
    ).toEqual({ segment: 'unknown' });
  });

  test('fn receives the undefined source', async () => {
    expect(
      await resolveMappingValue(
        undefined,
        { fn: (value) => (value === undefined ? 'miss' : 'hit') },
        { collector },
      ),
    ).toBe('miss');
  });

  test('condition false on an undefined source resolves nothing, not the fallback', async () => {
    expect(
      await resolveMappingValue(
        undefined,
        { condition: (value) => value !== undefined, value: 'unknown' },
        { collector },
      ),
    ).toBeUndefined();
  });

  test('consent comes from the context, never from the value', async () => {
    expect(
      await resolveMappingValue(
        { consent: { marketing: true }, segment: 'loyal' },
        { key: 'segment', consent: { marketing: true } },
        { collector, consent: { marketing: false } },
      ),
    ).toBeUndefined();
  });
});

describe('getMappingValue keeps its guard and inference', () => {
  const collector = createMockCollector();

  test('an undefined source still resolves nothing, fallback included', async () => {
    expect(
      await getMappingValue(
        undefined,
        { key: 'segment', value: 'unknown' },
        { collector },
      ),
    ).toBeUndefined();
  });

  test('loop items that are undefined stay filtered out', async () => {
    expect(
      await getMappingValue(
        { items: [undefined, { id: 'a' }] },
        { loop: ['items', { key: 'id', value: 'fallback' }] },
        { collector },
      ),
    ).toEqual(['a']);
  });

  test('consent is still inferred from the value', async () => {
    expect(
      await getMappingValue(
        { consent: { marketing: true }, segment: 'loyal' },
        { key: 'segment', consent: { marketing: true } },
        { collector },
      ),
    ).toBe('loyal');
  });
});

describe('a null value maps as before', () => {
  const collector = createMockCollector();
  const event = createEvent({ data: { id: 'A', coupon: null, price: 9 } });

  test.each<[string, Mapping.Value, WalkerOS.Property | undefined]>([
    [
      'a key fallback replaces null',
      { key: 'data.coupon', value: 'none' },
      'none',
    ],
    [
      'a map leaves the null key out',
      { map: { id: 'data.id', coupon: 'data.coupon' } },
      { id: 'A' },
    ],
    ['an object holding null maps to nothing', { key: 'data' }, undefined],
    ['a sibling value still maps', { key: 'data.price' }, 9],
  ])('%s', async (_, mapping, expected) => {
    expect(await getMappingValue(event, mapping, { collector })).toStrictEqual(
      expected,
    );
  });
});

describe('loop items never supply their own consent', () => {
  const cases: Array<{
    name: string;
    event?: WalkerOS.Consent;
    collector: WalkerOS.Consent;
    item: WalkerOS.Consent;
    expected: string[];
  }> = [
    {
      name: 'event consent denies, the item claims a grant',
      event: { marketing: false },
      collector: {},
      item: { marketing: true },
      expected: [],
    },
    {
      name: 'event consent grants',
      event: { marketing: true },
      collector: {},
      item: { marketing: true },
      expected: ['a'],
    },
    {
      name: 'event consent grants, the item claims a denial',
      event: { marketing: true },
      collector: {},
      item: { marketing: false },
      expected: ['a'],
    },
    {
      name: 'collector consent denies, the item claims a grant',
      event: undefined,
      collector: { marketing: false },
      item: { marketing: true },
      expected: [],
    },
    {
      name: 'collector consent grants',
      event: undefined,
      collector: { marketing: true },
      item: { marketing: true },
      expected: ['a'],
    },
  ];

  test.each(cases)('$name', async ({ event, collector, item, expected }) => {
    expect(
      await getMappingValue(
        {
          ...(event ? { consent: event } : {}),
          items: [{ consent: item, id: 'a' }],
        },
        { loop: ['items', { key: 'id', consent: { marketing: true } }] },
        { collector: createMockCollector({ consent: collector }) },
      ),
    ).toEqual(expected);
  });
});

describe('a mapping root gives its event to the value gate', () => {
  const ip = '192.0.2.1';
  const rootOf = (consent?: WalkerOS.Consent) =>
    createMappingRoot(
      { ip },
      { name: 'order complete', ...(consent ? { consent } : {}) },
    );
  const ipGate: Mapping.Value = {
    key: 'ingest.ip',
    consent: { marketing: true },
  };

  test.each<
    [WalkerOS.Consent | undefined, WalkerOS.Consent, string | undefined]
  >([
    [{ marketing: true }, {}, ip],
    [{}, { marketing: true }, undefined],
    [{ marketing: false }, { marketing: true }, undefined],
    [undefined, { marketing: true }, ip],
  ])(
    'event consent %j, collector consent %j gives %s',
    async (event, collector, expected) => {
      expect(
        await getMappingValue(rootOf(event), ipGate, {
          collector: createMockCollector({ consent: collector }),
        }),
      ).toBe(expected);
    },
  );

  test('hands a fn the root event as its event', async () => {
    expect(
      await getMappingValue(
        rootOf({ marketing: true }),
        { fn: (_value, context) => context.event.name },
        { collector: createMockCollector() },
      ),
    ).toBe('order complete');
  });

  test("keeps an explicit context consent over the root event's", async () => {
    expect(
      await getMappingValue(rootOf({}), ipGate, {
        collector: createMockCollector(),
        consent: { marketing: true },
      }),
    ).toBe(ip);
  });
});

describe('matchMappingRule', () => {
  const collector = createMockCollector();
  it('stays synchronous for sync conditions and equals getMappingEvent', async () => {
    const mapping: Mapping.Rules = {
      order: {
        complete: [{ condition: () => false, name: 'a' }, { name: 'b' }],
      },
    };
    const result = core.matchMappingRule(
      { name: 'order complete' },
      mapping,
      collector,
    );
    expect(core.isThenable(result)).toBe(false);
    expect(result).toStrictEqual(
      await getMappingEvent({ name: 'order complete' }, mapping, collector),
    );
  });
  it('returns a promise only for an async condition', async () => {
    const mapping: Mapping.Rules = {
      order: { complete: { condition: async () => true, name: 'a' } },
    };
    const result = core.matchMappingRule(
      { name: 'order complete' },
      mapping,
      collector,
    );
    expect(core.isThenable(result)).toBe(true);
    expect(await result).toStrictEqual({
      eventMapping: mapping.order?.complete,
      mappingKey: 'order complete',
    });
  });
  it('keeps both empty shapes', () => {
    expect(
      core.matchMappingRule({ name: 'page view' }, undefined, collector),
    ).toStrictEqual({});
    expect(
      core.matchMappingRule(
        { name: 'page view' },
        { order: { complete: {} } },
        collector,
      ),
    ).toStrictEqual({ eventMapping: undefined, mappingKey: '' });
  });
});

describe('getMappingCandidates', () => {
  it.each<[string, Mapping.Rules, string[]]>([
    [
      'exact, then * *',
      { page: { view: {} }, '*': { '*': {} } },
      ['page view', '* *'],
    ],
    ['wildcard entity with the action', { '*': { view: {} } }, ['* view']],
    ['the entity with a wildcard action', { page: { '*': {} } }, ['page *']],
    ['* * once', { '*': { '*': {} } }, ['* *']],
    ['nothing', { order: { complete: {} } }, []],
    [
      'all four tiers in order',
      { page: { view: {}, '*': {} }, '*': { view: {}, '*': {} } },
      ['page view', 'page *', '* view', '* *'],
    ],
    [
      'entity without the action falls to * action',
      { page: { click: {} }, '*': { view: {} } },
      ['* view'],
    ],
  ])('%s', (_label, mapping, keys) => {
    expect(
      core.getMappingCandidates('page view', mapping).map((c) => c.key),
    ).toEqual(keys);
  });
  it('lists a tier met twice once (a name with a literal *)', () => {
    expect(
      core
        .getMappingCandidates('* view', { '*': { view: {}, '*': {} } })
        .map((c) => c.key),
    ).toEqual(['* view', '* *']);
  });
});

describe('processEventMapping with a selected rule', () => {
  it('uses the given rule and runs no condition', async () => {
    const condition = jest.fn(() => true);
    const config: Mapping.Config = {
      mapping: { order: { complete: { condition, name: 'x' } } },
    };
    const given: Mapping.Rule = { name: 'given' };
    const out = await core.processEventMapping(
      createEvent({ name: 'order complete' }),
      config,
      createMockCollector(),
      { eventMapping: given, mappingKey: 'order complete' },
    );
    expect(condition).not.toHaveBeenCalled();
    expect(out.event.name).toBe('given');
  });
  it('treats {} as no rule and never matches again', async () => {
    const config: Mapping.Config = {
      mapping: { order: { complete: { name: 'x' } } },
    };
    const out = await core.processEventMapping(
      createEvent({ name: 'order complete' }),
      config,
      createMockCollector(),
      {},
    );
    expect(out.mapping).toBeUndefined();
    expect(out.event.name).toBe('order complete');
  });
});
