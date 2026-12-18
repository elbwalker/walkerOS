import { refFor } from './reference';

test('a reference is ap_ and eight base-36 characters, never all digits', () => {
  const reference = refFor('J-1001');
  expect(reference).toMatch(/^ap_[0-9a-z]{8}$/);
  expect(reference).not.toMatch(/^\d+$/);
});

test('the same job keeps its reference', () => {
  expect(refFor('J-1002')).toBe(refFor('J-1002'));
});

test('two jobs get two references', () => {
  expect(refFor('J-1003')).not.toBe(refFor('J-1004'));
});
