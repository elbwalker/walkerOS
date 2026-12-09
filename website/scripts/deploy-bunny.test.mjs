import { test } from 'node:test';
import assert from 'node:assert/strict';
import { selectStale } from './deploy-bunny.mjs';

const DAY = 24 * 60 * 60 * 1000;
const NOW = Date.parse('2026-12-09T12:00:00Z');
// Bunny lists LastChanged without a zone suffix.
const daysAgo = (days) => new Date(NOW - days * DAY).toISOString().slice(0, -1);

test('prune deletes dropped pages at once and other files after the grace period', () => {
  const remote = [
    { path: 'index.html', lastChanged: daysAgo(90) },
    { path: 'assets/js/main.kept.js', lastChanged: daysAgo(90) },
    { path: 'assets/js/main.old.js', lastChanged: daysAgo(61) },
    { path: 'assets/js/main.recent.js', lastChanged: daysAgo(59) },
    { path: 'docs/removed/index.html', lastChanged: daysAgo(1) },
    { path: 'assets/js/main.undated.js', lastChanged: 'not a date' },
  ];
  const local = new Set(['index.html', 'assets/js/main.kept.js']);

  assert.deepEqual(selectStale(remote, local, NOW), [
    'assets/js/main.old.js',
    'docs/removed/index.html',
  ]);
});
