import { withoutRemovedKeys } from '../withoutRemovedKeys';

describe('withoutRemovedKeys', () => {
  const values = { em: ['a', 'b'], ip: '203.0.113.7' };

  it.each<[string, string[] | undefined, string | undefined, object]>([
    ['no remove', undefined, 'user_data', values],
    [
      'a key under the parent',
      ['user_data.em'],
      'user_data',
      { ip: values.ip },
    ],
    ['the parent itself', ['user_data'], 'user_data', {}],
    [
      'one item of a list',
      ['user_data.em.0'],
      'user_data',
      { em: ['b'], ip: values.ip },
    ],
    ['a path under another parent', ['user.em', 'em'], 'user_data', values],
    ['a top-level key', ['ip', 'user_data.em'], undefined, { em: values.em }],
  ])('%s', (_, remove, parent, kept) => {
    const before = structuredClone(values);
    expect(withoutRemovedKeys(values, { remove }, parent)).toEqual(kept);
    expect(values).toEqual(before);
  });

  it('keeps every value without a rule', () => {
    expect(withoutRemovedKeys(values, undefined, 'user_data')).toEqual(values);
  });
});
