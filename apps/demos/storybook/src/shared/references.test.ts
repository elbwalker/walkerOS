import { references } from './references';

const prefixes = ['ap_', 'bk_', 'lead_'];

it.each(prefixes)(
  'a %s reference is the prefix and eight base-36 characters',
  (prefix) => {
    expect(references(prefix)('one')).toMatch(
      new RegExp(`^${prefix}[0-9a-z]{8}$`),
    );
  },
);

it.each(prefixes)('the same key keeps its %s reference', (prefix) => {
  const refFor = references(prefix);
  expect(refFor('one')).toBe(refFor('one'));
});

it.each(prefixes)('two keys get two %s references', (prefix) => {
  const refFor = references(prefix);
  expect(refFor('one')).not.toBe(refFor('two'));
});
