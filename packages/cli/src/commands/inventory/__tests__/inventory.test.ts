import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'fs';
import { tmpdir } from 'os';
import { join } from 'path';
import { stripVTControlCharacters } from 'util';
import { Command } from 'commander';
import { registerInventoryCommand } from '../index.js';

const FLOW = join(__dirname, 'fixtures', 'flow.json');
const CAPTURE = join(__dirname, 'fixtures', 'capture.ndjson');
const VALUES =
  /ORD-|812|649|77123|WINTER|ada@|NAMELESS|LEAK|Unexpected|JSON at/;

let dir: string;
let stdout: string;
let stderr: string;

class Exit extends Error {}

/** Runs the command as the terminal does and gives its exit code. */
async function run(...args: string[]) {
  stdout = '';
  stderr = '';
  process.exitCode = undefined;
  let exited: number | undefined;
  const program = new Command();
  program.configureOutput({ writeErr: (text) => (stderr += text) });
  registerInventoryCommand(program, (code) => {
    exited = code;
    throw new Exit();
  });
  await program
    .parseAsync(['inventory', ...args], { from: 'user' })
    .catch((error) => {
      if (!(error instanceof Exit)) throw error;
    });
  return exited ?? process.exitCode;
}

function write(name: string, content: string): string {
  const path = join(dir, name);
  writeFileSync(path, content);
  return path;
}

beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), 'walkeros-inventory-'));
  jest.spyOn(process.stdout, 'write').mockImplementation((chunk) => {
    stdout += chunk;
    return true;
  });
  jest.spyOn(console, 'error').mockImplementation((...args) => {
    // A runner that forces colours (turbo does) wraps the text in codes.
    stderr += `${stripVTControlCharacters(args.join(' '))}\n`;
  });
});

afterEach(() => {
  jest.restoreAllMocks();
  process.exitCode = undefined;
  rmSync(dir, { recursive: true, force: true });
});

describe('walkeros inventory', () => {
  it('lists each event with its standing, types, facts and readers', async () => {
    expect(await run(FLOW, '--events', CAPTURE, '--flow', 'shop')).toBe(0);
    expect(stdout.trim()).toBe(
      `
Events: 5
Judged against the contract rule shop.
Counted, not listed: 1 without a name, or with one longer than 64 characters

cart add: seen-unplanned, seen 1
  user | object in 1 of 1 | unjudged
  user.email | string in 1 of 1 | unjudged
  read in code by crm

order complete: planned-seen, seen 3
  data | object in 3 of 3 | contract: object
  data.coupon | string in 1 of 3 | undeclared
  data.id | string in 2 of 3 | contract: string | required-absent
  data.items | number in 2 of 3 | contract: integer | integer
  data.value | string in 1 of 3, number in 2 of 3 | contract: number | types-differ | read by ads
  read in code by crm

product view: planned-unseen, seen 0
  read in code by crm
`.trim(),
    );
    expect(stdout + stderr).not.toMatch(VALUES);
  });

  it('gives the same facts and the rule as JSON', async () => {
    expect(
      await run(FLOW, '--events', CAPTURE, '--flow', 'shop', '--json'),
    ).toBe(0);
    const answer = JSON.parse(stdout);
    expect(answer).toMatchObject({ rule: 'shop', overflow: 1 });
    expect(answer.events).toHaveLength(3);
    expect(answer.events[1]).toMatchObject({
      name: 'order complete',
      standing: 'planned-seen',
      seen: 3,
      readByCode: ['crm'],
    });
    expect(answer.events[1].keys).toContainEqual({
      path: 'data.value',
      declared: ['number'],
      required: true,
      present: 3,
      types: [
        { type: 'string', count: 1 },
        { type: 'number', count: 2 },
      ],
      overflow: 0,
      facts: ['types-differ'],
      readBy: ['ads'],
    });
    expect(stdout + stderr).not.toMatch(VALUES);
  });

  it('exits 1 on a finding named by --fail-on, and says which', async () => {
    const args = [FLOW, '--flow', 'shop', '--events'];
    const clean = write(
      'clean.json',
      '[{"name":"order complete","data":{"id":"a","value":1}}]',
    );

    expect(await run(...args, CAPTURE, '--fail-on', 'types-differ')).toBe(1);
    expect(stderr).toBe('Found types-differ\n');
    expect(await run(...args, clean, '--fail-on', 'types-differ')).toBe(0);
    expect(stderr).toBe('');

    expect(
      await run(
        ...[...args, clean, '--fail-on', 'types-differ, undeclared'],
        ...['--fail-on', 'planned-unseen'],
      ),
    ).toBe(1);
    expect(stderr).toBe('Found planned-unseen\n');
  });

  it('compares every key of a capture, however large', async () => {
    const data = Object.fromEntries(
      Array.from({ length: 90 }, (_, index) => [`key${index}`, 1]),
    );
    const events = Array.from({ length: 250 }, (_, index) => ({
      name: `page view${index}`,
      data,
    }));
    const last = { name: 'order complete', data: { id: 'a', value: '1' } };
    const large = write('large.json', JSON.stringify([...events, last]));

    expect(
      await run(
        ...[FLOW, '--flow', 'shop', '--events', large],
        ...['--fail-on', 'types-differ'],
      ),
    ).toBe(1);
    expect(stderr).toBe('Found types-differ\n');
    expect(stdout).not.toContain('not listed');
  });

  it('says that keys past the bounds were not compared', async () => {
    const args = [FLOW, '--flow', 'shop', '--events'];
    const nameless = write('nameless.ndjson', '{"data":{}}');
    const nested = write('dotted.ndjson', '{"name":"a b","data":{"x.y":1}}');

    for (const capture of [nameless, nested]) {
      expect(await run(...args, capture, '--fail-on', 'types-differ')).toBe(0);
      expect(stderr).toContain('add overflow to --fail-on');
      expect(await run(...args, capture, '--fail-on', 'overflow')).toBe(1);
      expect(stderr).toBe('Found overflow\n');
      expect(await run(...args, capture)).toBe(0);
      expect(stderr).toBe('');
    }
  });

  it('warns of a $flow reference that does not resolve, once', async () => {
    const config = JSON.parse(readFileSync(FLOW, 'utf-8'));
    config.contract.shop.description = '$flow.none.url';
    const flow = write('flow.json', JSON.stringify(config));

    expect(await run(flow, '--flow', 'shop', '--events', CAPTURE)).toBe(0);
    expect(stderr.match(/\$flow\.none\.url cannot resolve/g)).toHaveLength(1);
  });

  it.each([
    ['a linked rule', ['--flow', 'shop'], 'shop'],
    [
      '--rule over the link',
      ['--flow', 'shop', '--rule', 'default'],
      'default',
    ],
    ['--rule among several', ['--flow', 'both', '--rule', 'shop'], 'shop'],
    ['default for an inline schema', ['--flow', 'inline'], 'default'],
    ['--rule over a $var', ['--flow', 'hidden', '--rule', 'shop'], 'shop'],
  ])('judges against %s', async (_, args, rule) => {
    expect(await run(FLOW, '--events', CAPTURE, '--json', ...args)).toBe(0);
    expect(JSON.parse(stdout).rule).toBe(rule);
  });

  it('judges against the rule a validate step of a fixed version links', async () => {
    const flow = write(
      'flow.json',
      readFileSync(FLOW, 'utf-8').replaceAll(
        '"@walkeros/transformer-validate"',
        '"@walkeros/transformer-validate@4.11.0"',
      ),
    );
    const args = [flow, '--events', CAPTURE, '--flow', 'shop', '--json'];
    expect(await run(...args)).toBe(0);
    expect(JSON.parse(stdout).rule).toBe('shop');
  });

  it('judges nothing without a contract', async () => {
    const { flows } = JSON.parse(readFileSync(FLOW, 'utf-8'));
    const flow = write(
      'flow.json',
      JSON.stringify({ version: 4, flows: { only: flows.inline } }),
    );
    expect(await run(flow, '--events', CAPTURE)).toBe(0);
    expect(stdout).toContain('No contract rule, so nothing is judged.');
  });

  it.each([
    [
      'an unknown finding',
      ['--flow', 'shop', '--events', CAPTURE, '--fail-on', 'types-differs'],
      '"types-differs"',
    ],
    ['no --events', ['--flow', 'shop'], '--events is required'],
    ['--events without a path', ['--flow', 'shop', '--events'], '--events'],
    [
      'a missing capture',
      ['--flow', 'shop', '--events', 'none.ndjson'],
      'none.ndjson',
    ],
    ['several flows', ['--events', CAPTURE], 'shop, both, inline, hidden'],
    [
      'several linked rules',
      ['--events', CAPTURE, '--flow', 'both'],
      '--rule: default, shop',
    ],
    [
      'a rule linked through a $var',
      ['--events', CAPTURE, '--flow', 'hidden'],
      '"$var.linkedRule", which names no contract rule, pick one with --rule: default, shop',
    ],
    [
      'an undefined rule',
      ['--events', CAPTURE, '--flow', 'shop', '--rule', 'x'],
      'no rule "x"',
    ],
  ])('exits 2 on %s', async (_, args, message) => {
    expect(await run(FLOW, ...args)).toBe(2);
    expect(stderr).toContain(message);
    expect(stdout).toBe('');
  });

  it.each([
    ['a broken line', '{"name":"a b"}\n\n{"name":"a b","data":LEAK}', 'Line 3'],
    ['a line without an event', '{"name":"a b"}\n"LEAK"', 'Line 2'],
    ['a broken array', '[{"name":"a b","data":LEAK}]', 'JSON array'],
    ['an item without an event', '[{"name":"a b"},"LEAK"]', 'Item 2'],
  ])('exits 2 on %s without quoting it', async (_, content, message) => {
    const broken = write('broken.ndjson', content);
    const args = [FLOW, '--flow', 'shop', '--events', broken];
    expect(await run(...args, '--fail-on', 'types-differ')).toBe(2);
    expect(stderr).toContain(message);
    expect(stdout + stderr).not.toMatch(VALUES);
  });
});
