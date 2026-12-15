/**
 * @jest-environment node
 */
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { vendorFactsProblem } from '../vendorFacts';

const fact = {
  id: 'api-version',
  claim: 'The API is at version 2.',
  source: {
    url: 'https://vendor.example/changelog',
    read: '2026-12-10',
    quote: 'The current version is 2.',
  },
};

const valid = JSON.stringify({ facts: [fact] });

describe('vendorFactsProblem', () => {
  let root: string;

  beforeEach(() => {
    root = mkdtempSync(join(tmpdir(), 'kit-vendor-'));
  });

  afterEach(() => rmSync(root, { recursive: true, force: true }));

  it.each([
    ['no file', undefined, undefined],
    ['a valid file', valid, undefined],
    [
      'a valid file with a past recheck',
      JSON.stringify({ facts: [{ ...fact, recheck: '2020-01-01' }] }),
      undefined,
    ],
    ['a trailing comma', `{ "facts": [], }`, 'vendor.json is not JSON:'],
    ['a BOM before the object', `\uFEFF${valid}`, 'vendor.json is not JSON:'],
    ['an empty file', '', 'vendor.json is not JSON:'],
    [
      'an extra fact key',
      JSON.stringify({ facts: [{ ...fact, ours: 'internal' }] }),
      'vendor.json facts.0: ',
    ],
    [
      'a duplicate id',
      JSON.stringify({ facts: [fact, fact] }),
      'vendor.json facts.1.id: duplicate fact id api-version',
    ],
  ])('%s', async (_case, content, expected) => {
    if (content !== undefined)
      writeFileSync(join(root, 'vendor.json'), content);
    const problems = await vendorFactsProblem(root);
    if (expected === undefined) expect(problems).toBeUndefined();
    else expect(problems?.[0]).toMatch(new RegExp(`^${escape(expected)}`));
  });

  it('names the extra key', async () => {
    writeFileSync(
      join(root, 'vendor.json'),
      JSON.stringify({ facts: [{ ...fact, ours: 'internal' }] }),
    );
    expect(await vendorFactsProblem(root)).toEqual([
      expect.stringContaining('"ours"'),
    ]);
  });

  it('reports a vendor.json it cannot read', async () => {
    mkdirSync(join(root, 'vendor.json'));
    expect(await vendorFactsProblem(root)).toEqual([
      expect.stringMatching(/^vendor\.json unreadable: /),
    ]);
  });
});

function escape(text: string): string {
  return text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}
