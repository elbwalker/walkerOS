import { mapsKey } from '../mapsKey';

describe('mapsKey', () => {
  const nested = { map: { user_data: { map: { em: 'user.email' } } } };

  it.each<[string, unknown, string[], boolean]>([
    ['a nested map', nested, ['user_data', 'em'], true],
    ['the key of a map on the way', nested, ['user_data'], true],
    [
      'a map behind a consent gate',
      { map: { user_data: { ...nested.map.user_data, consent: { a: true } } } },
      ['user_data', 'em'],
      true,
    ],
    [
      'a fallback list',
      { map: { user_data: ['user', { map: { em: 'user.email' } }] } },
      ['user_data', 'em'],
      true,
    ],
    ['a list of mappings', [undefined, nested], ['user_data', 'em'], true],
    ['a key not named', nested, ['user_data', 'ph'], false],
    ['no mapping', undefined, ['user_data', 'em'], false],
    [
      'a function, which names no key',
      { map: { user_data: { fn: () => ({ em: 'a' }) } } },
      ['user_data', 'em'],
      false,
    ],
    [
      'a path to a whole object, which names no key',
      { map: { user_data: 'user' } },
      ['user_data', 'em'],
      false,
    ],
    [
      'an inherited name',
      { map: { user_data: { map: {} } } },
      ['user_data', 'constructor'],
      false,
    ],
  ])('%s', (_, data, path, named) => {
    expect(mapsKey(data, path)).toBe(named);
  });
});
