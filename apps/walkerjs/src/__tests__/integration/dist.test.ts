import { readFileSync } from 'fs';
import { join } from 'path';
import { gzipSync } from 'zlib';
import { isString, type Flow } from '@walkeros/core';

// Reads the built files: `npm run test:integration` runs after the build of
// this package and of core.
const root = join(__dirname, '../../../../..');
const walkerjs = readFileSync(join(root, 'apps/walkerjs/dist/walker.js'));
const { version }: { version: string } = JSON.parse(
  readFileSync(join(root, 'apps/walkerjs/package.json'), 'utf8'),
);
const builds: [string, string][] = [
  ['dist/walker.js', walkerjs.toString('utf8')],
  ...['index.mjs', 'index.js'].map((name): [string, string] => [
    `core dist/${name}`,
    readFileSync(join(root, 'packages/core/dist', name), 'utf8'),
  ]),
];

// The Tag Mode loader budget: dist/walker.js without the loader (gzip level
// 9) plus at most 700 bytes for the loader.
// In effect this caps walker.js's total size: a PR that grows walker.js for
// another reason raises BEFORE_LOADER_GZIP_BYTES by its measured delta and
// says so.
const BEFORE_LOADER_GZIP_BYTES = 43_016;
const LOADER_BUDGET_BYTES = 700;

it('keeps the Tag Mode loader within its budget', () => {
  // A `next` version is longer than a stable one, which is no growth.
  const code = walkerjs.toString('utf8').split(version).join('0.0.0');
  expect(gzipSync(code, { level: 9 }).length).toBeLessThanOrEqual(
    BEFORE_LOADER_GZIP_BYTES + LOADER_BUDGET_BYTES,
  );
});

// A loader target as the minifier emits it: an object literal with `app` and
// `base` in either order. Scoped to that shape, so another URL elsewhere in a
// build cannot trip the check.
const TARGET =
  /["']?(app|base)["']?\s*:\s*(["'`])([^"'`]*)\2\s*,\s*["']?(app|base)["']?\s*:\s*(["'`])([^"'`]*)\5/g;

function targets(code: string): { app: string; base: string }[] {
  const found: { app: string; base: string }[] = [];
  TARGET.lastIndex = 0;
  let match = TARGET.exec(code);
  while (match) {
    const [, firstKey, , first, secondKey, , second] = match;
    if (firstKey !== secondKey)
      found.push(
        firstKey === 'app'
          ? { app: first, base: second }
          : { app: second, base: first },
      );
    match = TARGET.exec(code);
  }
  return found;
}

it.each(builds)('%s carries the production target only', (_name, code) => {
  const found = targets(code);
  expect(found).toEqual([
    {
      app: 'https://app.walkeros.io',
      base: 'https://cdn.walkeros.io/tag-mode/',
    },
  ]);
  for (const { app, base } of found)
    for (const value of [app, base])
      for (const marker of ['localhost', 'stage.', 'http://'])
        expect(value).not.toContain(marker);
  expect(code).not.toMatch(/stage\.(app|cdn)\.walkeros\.io/);
});

it('dist/walker.js names no localhost anywhere', () => {
  expect(walkerjs.toString('utf8')).not.toMatch(/localhost/);
});

// Contracts serve tests and tools; a page never needs them, so the browser
// file carries none. Read from core's build, the code walker.js bundles.
it('dist/walker.js carries no default contract', () => {
  const { defaultContracts }: { defaultContracts: Flow.Contract } = require(
    join(root, 'packages/core/dist/index.js'),
  );
  const texts = Object.values(defaultContracts).flatMap((rule) =>
    Object.values(rule.events ?? {}).flatMap((actions) =>
      Object.values(actions).flatMap(({ title, description }) => [
        title,
        description,
      ]),
    ),
  );
  expect(texts.length).toBeGreaterThan(0);
  const code = walkerjs.toString('utf8');
  for (const text of texts)
    if (isString(text)) expect(code).not.toContain(text);
  expect(code).not.toMatch(/"?extend"?:"default"/);
});
