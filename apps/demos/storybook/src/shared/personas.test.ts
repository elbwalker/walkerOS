import {
  personaFromSearch,
  personas,
  searchForPersona,
  userAttribute,
  type PersonaKey,
} from './personas';

test('persona users', () => {
  const byKey = Object.fromEntries(personas.map((p) => [p.key, p.user]));
  expect(byKey.anonymous).toBeUndefined();
  expect(userAttribute(byKey.lisa ?? {})).toBe(
    'id:lisa-loyal;email:lisa@example.com;segment:vip',
  );
  expect(userAttribute(byKey.sam ?? {})).toBe(
    'id:sam-sales;email:sam@example.com',
  );
  expect(userAttribute(byKey.nina ?? {})).toBe(
    'id:nina-new;email:nina@example.com',
  );
  // A missing key, never `segment:undefined`, which arrives as a string.
  expect(byKey.sam && 'segment' in byKey.sam).toBe(false);
});

test('persona labels', () => {
  expect(personas.map((p) => p.label)).toEqual([
    'Anonymous',
    'Lisa Loyal',
    'Sam Sales',
    'Nina New',
  ]);
});

test('the persona a search names', () => {
  expect(personaFromSearch('')).toBe('anonymous');
  expect(personaFromSearch('?user=lisa')).toBe('lisa');
  expect(personaFromSearch('?user=nina&auth=signup')).toBe('nina');
  expect(personaFromSearch('?user=nobody')).toBe('anonymous');
});

// A switch logs in or signs up on the load after it; Anonymous logs out.
test.each<[PersonaKey, string, string]>([
  ['anonymous', '?a=1&user=sam', '?a=1'],
  ['lisa', '?a=1', '?a=1&user=lisa&auth=login'],
  ['sam', '?user=lisa', '?user=sam&auth=login'],
  ['nina', '', '?user=nina&auth=signup'],
])('the search for %s from "%s" is "%s"', (key, from, to) => {
  expect(searchForPersona(from, key)).toBe(to);
});
