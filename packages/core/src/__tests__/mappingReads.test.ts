import type { Mapping } from '../types';
import {
  createMockContext,
  flattenIncludeSections,
  getEvent,
  getMappingValue,
} from '..';
import { mappingReads } from '../mappingReads';
import { SHAPE_SECTIONS } from '../shapes';

const condition = () => true;

describe('mappingReads', () => {
  it.each<[string, Mapping.Value, string[], number]>([
    ['a string', 'data.value', ['data.value'], 0],
    [
      'a key, not its static value',
      { key: 'data.currency', value: 'EUR' },
      ['data.currency'],
      0,
    ],
    [
      'a list of alternatives',
      ['data.id', { key: 'data.sku' }],
      ['data.id', 'data.sku'],
      0,
    ],
    [
      'a map',
      { map: { value: 'data.total', user: { map: { id: 'user.id' } } } },
      ['data.total', 'user.id'],
      0,
    ],
    [
      'a set',
      { set: ['data.id', 'globals.lang'] },
      ['data.id', 'globals.lang'],
      0,
    ],
    [
      'the items of a loop, not its scope',
      { loop: ['nested', { map: { name: 'data.name', qty: { value: 1 } } }] },
      ['nested.*.data.name'],
      0,
    ],
    [
      'a loop inside a loop',
      { loop: ['nested', { loop: [{ key: 'nested' }, 'data.id'] }] },
      ['nested.*.nested.*.data.id'],
      0,
    ],
    [
      'a loop over a path with a star',
      { loop: ['data.items.*', 'price'] },
      ['data.items.*.price'],
      0,
    ],
    [
      'a loop over one of two lists',
      { loop: [['data.items', 'nested'], 'id'] },
      ['data.items.*.id', 'nested.*.id'],
      0,
    ],
    [
      'a loop over the event itself',
      { loop: ['this', { map: { id: 'data.id' } }] },
      ['data.id'],
      0,
    ],
    ['fn', { fn: (event) => event }, [], 1],
    [
      '$code beside a path',
      { map: { id: 'data.id', name: '$code:(event) => event.data.name' } },
      ['data.id'],
      1,
    ],
    [
      'the items of a list a function made, by no name',
      { loop: [{ fn: () => [] }, { map: { id: 'data.id' } }] },
      [],
      2,
    ],
    ['a variable', '$var.idPath', [], 1],
    ['an empty config', {}, [], 0],
  ])('reads %s', (_, data, paths, unknown) => {
    const expected = { paths, unknown };

    expect(
      mappingReads(
        { mapping: { order: { complete: { data } } } },
        'order complete',
      ),
    ).toEqual(expected);
    expect(mappingReads({ data }, 'order complete')).toEqual(expected);
    expect(mappingReads({ policy: { any: data } }, 'order complete')).toEqual(
      expected,
    );
  });

  const items = [{ price: 1 }, { price: 2 }];
  const event = {
    name: 'order complete',
    data: { id: 'o1', value: 3, items },
    consent: { marketing: true },
  };
  it.each<[string, Mapping.Value, unknown, string[], number]>([
    [
      'the map beside a key',
      { key: 'data.id', map: { v: 'data.value' } },
      { v: 3 },
      ['data.value'],
      0,
    ],
    [
      'the loop beside a map',
      { loop: ['data.items', 'price'], map: { v: 'data.value' } },
      [1, 2],
      ['data.items.*.price'],
      0,
    ],
    [
      'the set beside a key',
      { set: ['data.value'], key: 'data.id' },
      [3],
      ['data.value'],
      0,
    ],
    [
      'the key beside fn',
      { key: 'data.id', fn: () => 1 },
      'o1',
      ['data.id'],
      0,
    ],
    [
      'whole items where the loop maps them by a condition only',
      { loop: ['data.items', { condition }] },
      items,
      ['data.items.*'],
      0,
    ],
    [
      'the whole event for a value of a condition only',
      { condition },
      event,
      [...SHAPE_SECTIONS],
      0,
    ],
    [
      'the whole event for a value of consent only',
      { consent: { marketing: true } },
      event,
      [...SHAPE_SECTIONS],
      0,
    ],
    ['the whole event for an empty key', '', event, [...SHAPE_SECTIONS], 0],
    ['nothing for a static value', { condition, value: 'x' }, 'x', [], 0],
    ['an empty map', { key: 'data.id', map: {} }, {}, [], 0],
  ])(
    'reads as the collector does: %s',
    async (_, data, made, paths, unknown) => {
      const { collector } = createMockContext();

      expect(await getMappingValue(event, data, { collector })).toEqual(made);
      expect(mappingReads({ policy: { any: data } }, event.name)).toEqual({
        paths,
        unknown,
      });
    },
  );

  it('counts a reference in place of a producer as a read by no name', () => {
    const data = JSON.parse('{"map":"$def.map","key":"data.id"}');

    expect(mappingReads({ data }, 'order complete')).toEqual({
      paths: [],
      unknown: 1,
    });
  });

  it.each<[string, Mapping.Rules, string[]]>([
    [
      'the config and the exact rule before a wildcard',
      { order: { complete: { data: 'a' }, '*': { data: 'b' } } },
      ['config', 'a'],
    ],
    [
      'the wildcards in lookup order',
      { '*': { '*': { data: 'c' }, complete: { data: 'b' } } },
      ['config', 'b'],
    ],
    [
      'conditional rules up to the first without a condition',
      {
        order: {
          complete: [{ condition, data: 'a' }, { data: 'b' }, { data: 'c' }],
          '*': { data: 'd' },
        },
      },
      ['config', 'a', 'b'],
    ],
    [
      'the next candidate where every rule has a condition',
      { order: { complete: { condition, data: 'a' }, '*': { data: 'b' } } },
      ['config', 'a', 'b'],
    ],
    [
      'no rule of another event',
      { product: { view: { data: 'a' } } },
      ['config'],
    ],
    [
      'nothing of an ignored event',
      { order: { complete: { ignore: true, data: 'a' } } },
      [],
    ],
    [
      'nothing of an ignoring rule, which ends the lookup',
      {
        order: {
          complete: [
            { condition, data: 'a' },
            { ignore: true, data: 'b' },
          ],
          '*': { data: 'c' },
        },
      },
      ['config', 'a'],
    ],
    [
      'the config where the ignoring rule has a condition',
      { order: { complete: { condition, ignore: true, data: 'a' } } },
      ['config'],
    ],
  ])('reads %s', (_, mapping, paths) => {
    expect(mappingReads({ mapping, data: 'config' }, 'order complete')).toEqual(
      { paths, unknown: 0 },
    );
  });

  it('reads the policy of the config and of the rule', () => {
    expect(
      mappingReads(
        {
          policy: { 'user.id': 'user.hash' },
          mapping: {
            order: { complete: { policy: { 'data.id': 'data.sku' } } },
          },
        },
        'order complete',
      ).paths,
    ).toEqual(['user.hash', 'data.sku']);
  });

  it.each<[string[], string[]]>([
    [['data'], ['data']],
    [
      ['event', 'source'],
      [
        'source',
        'entity',
        'action',
        'id',
        'timestamp',
        'name',
        'trigger',
        'timing',
      ],
    ],
    [['nested', 'custom', 'consent', 'unknown'], []],
  ])('reads what include %j flattens', (include, paths) => {
    expect(mappingReads({ include }, 'order complete')).toEqual({
      paths,
      unknown: 0,
    });
  });

  it('reads every part include all flattens of a whole event', () => {
    const event = getEvent('order complete', { user: { id: 'us3r' } });
    const parts = Object.keys(flattenIncludeSections(event, ['all'])).map(
      (key) => key.split('_')[0],
    );
    const { paths } = mappingReads({ include: ['all'] }, 'order complete');

    for (const part of new Set(parts))
      expect(paths).toContain(part === 'event' ? 'name' : part);
  });

  it('reads the include of a rule in place of the config', () => {
    const config = {
      include: ['data'],
      mapping: {
        order: { complete: { include: ['user'] } },
        page: { view: [{ condition, include: ['user'] }] },
      },
    };

    expect(mappingReads(config, 'order complete').paths).toEqual(['user']);
    expect(mappingReads(config, 'page view').paths).toEqual(['user', 'data']);
  });
});
