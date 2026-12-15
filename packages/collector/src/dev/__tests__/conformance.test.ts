import {
  copyFileSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from 'fs';
import { tmpdir } from 'os';
import path from 'path';
import type { Flow, Store, Trigger, WalkerOS } from '@walkeros/core';
import { isObject } from '@walkeros/core';
import { MINIMAL_EXAMPLE_FILE } from '@walkeros/core/dev';
import { startFlow } from '../../flow';
import { conformance, ConformanceError } from '../conformance';
import { blankPage, fixtures, scriptPage } from './fixtures';
import {
  batching,
  batchingByDefault,
  clientOnly,
  conditional,
  echoing,
  floating,
  good,
  grouping,
  identifying,
  loud,
  loudCoded,
  mappedOnly,
  namedView,
  rawHttps,
  settingLogging,
  siteScript,
  swallowing,
  swallowingByDefault,
  unbound,
} from './fixture-package/src';
import {
  dropping,
  hashing,
  ingestDecoding,
  ingestPassing,
} from './fixture-package/src/transformer';
import type { Client } from './fixture-package/src/store';
import { missing, remote, verboseStore } from './fixture-package/src/store';
import {
  chatty,
  forwarding,
  verboseSource,
} from './fixture-package/src/source';
import type { Vendor } from './fixture-package/src/vendor';
import {
  alwaysRevoking,
  consentAware,
  consentIgnoring,
  initCalling,
  scriptLoading,
  swallowingSdk,
  vendorGlobal,
} from './fixture-package/src/vendor';
import { eitherId, ga4Only } from './fixture-package/src/alternatives';

/** A module helper: published code that calls it cannot resolve it. */
function isPageView(event: unknown): boolean {
  return isObject(event) && event.name === 'page view';
}

/**
 * A package root that publishes a minimal example: the fixture package's
 * source files, linked, plus `src/examples/minimal.ts`, and the fixture's
 * package.json unless the test gives its own.
 */
function publishingRoot(packageJson?: object): string {
  const root = mkdtempSync(path.join(tmpdir(), 'kit-minimal-'));
  const src = path.join(fixtures.root, 'src');
  mkdirSync(path.join(root, 'src'));
  for (const name of readdirSync(src))
    symlinkSync(path.join(src, name), path.join(root, 'src', name));
  const file = path.join(root, 'src', MINIMAL_EXAMPLE_FILE);
  mkdirSync(path.dirname(file), { recursive: true });
  writeFileSync(file, `export const minimal = { settings: {} };\n`);
  if (packageJson)
    writeFileSync(path.join(root, 'package.json'), JSON.stringify(packageJson));
  else
    copyFileSync(
      path.join(fixtures.root, 'package.json'),
      path.join(root, 'package.json'),
    );
  return root;
}

describe('conformance kit', () => {
  beforeEach(() => {
    jest.useRealTimers();
  });

  it('passes a destination that reports everything', async () => {
    await expect(
      conformance('destination', good, { profile: 'http', ...fixtures }),
    ).resolves.toBeUndefined();
  });

  it('item 13 reports a vendor.json with an extra key', async () => {
    const root = mkdtempSync(path.join(tmpdir(), 'kit-vendor-'));
    symlinkSync(path.join(fixtures.root, 'src'), path.join(root, 'src'));
    copyFileSync(
      path.join(fixtures.root, 'package.json'),
      path.join(root, 'package.json'),
    );
    copyFileSync(
      path.join(fixtures.root, 'vendor.json'),
      path.join(root, 'vendor.json'),
    );
    const facts = JSON.parse(
      readFileSync(path.join(root, 'vendor.json'), 'utf8'),
    );
    facts.facts[0].note = 'internal';
    writeFileSync(path.join(root, 'vendor.json'), JSON.stringify(facts));
    const error = await conformance('destination', good, {
      profile: 'http',
      ...fixtures,
      root,
    }).catch((caught: unknown) => caught);
    rmSync(root, { recursive: true, force: true });
    expect(error).toBeInstanceOf(ConformanceError);
    expect(error).toMatchObject({
      items: [13],
      message: expect.stringContaining('"note"'),
    });
  });

  it('fails item 1 for an example whose published code needs its module, naming the example', async () => {
    const examples: Flow.StepExamples = {
      ...fixtures.examples,
      pageView: {
        ...fixtures.examples.pageView,
        mapping: { condition: (event: unknown) => isPageView(event) },
      },
    };
    await expect(
      conformance('destination', good, {
        profile: 'http',
        ...fixtures,
        examples,
      }),
    ).rejects.toMatchObject({
      items: [1],
      message: expect.stringContaining(
        'example pageView: published code fails: isPageView is not defined',
      ),
    });
  });

  it('fails item 1 for an example whose out names a call its run never makes, naming it', async () => {
    await expect(
      conformance('destination', good, {
        profile: 'http',
        ...fixtures,
        examples: {
          ...fixtures.examples,
          pageView: {
            ...fixtures.examples.pageView,
            out: [
              [
                'fetch',
                'https://127.0.0.1:9/other',
                { method: 'POST', body: '{"name":"page view"}' },
              ],
            ],
          },
        },
      }),
    ).rejects.toMatchObject({
      items: [1],
      message: expect.stringContaining('item 1: example pageView:'),
    });
  });

  it('fails item 1 under the http profile for a failure example whose declared outcome is not the reported one', async () => {
    const refused: Flow.StepExample = {
      public: false,
      in: fixtures.examples.pageView.in,
      respond: { status: 400 },
      out: fixtures.examples.pageView.out,
      outcome: { status: 'failed', code: 'mapping' },
    };
    const run = (example: Flow.StepExample) =>
      conformance('destination', good, {
        profile: 'http',
        ...fixtures,
        examples: { ...fixtures.examples, refused: example },
      });
    await expect(run(refused)).rejects.toMatchObject({
      items: expect.arrayContaining([1]),
      message: expect.stringContaining('example refused:'),
    });
    await expect(
      run({
        ...refused,
        outcome: { status: 'failed', code: 'transport', retryable: false },
      }),
    ).resolves.toBeUndefined();
  });

  describe('every probe runs an example with its own settings and config', () => {
    // The url, which init requires, is only in each example's own settings.
    const own = { settings: fixtures.settings };
    const examples: Flow.StepExamples = {
      pageView: { ...fixtures.examples.pageView, ...own },
      silent: { ...fixtures.examples.silent, ...own },
    };

    it('passes a destination whose required setting is only in its examples (item 4 still runs with settings {})', async () => {
      await expect(
        conformance('destination', good, {
          profile: 'http',
          ...fixtures,
          settings: {},
          examples,
        }),
      ).resolves.toBeUndefined();
    });
  });

  describe('an example with its own settings', () => {
    const schema = {
      ...fixtures.schema,
      properties: { url: { type: 'string' }, identify: { type: 'boolean' } },
    };
    const identified: Flow.StepExample = {
      in: fixtures.examples.pageView.in,
      settings: { identify: true },
      out: [
        [
          'fetch',
          'https://127.0.0.1:9/e',
          { method: 'POST', body: '{"name":"page view","user":"user-1"}' },
        ],
      ],
    };
    const run = (example: Flow.StepExample, schemaOf = schema) =>
      conformance('destination', identifying, {
        profile: 'http',
        ...fixtures,
        schema: schemaOf,
        examples: { ...fixtures.examples, identified: example },
      });

    it('passes item 1 when its out needs them', async () => {
      await expect(run(identified)).resolves.toBeUndefined();
    });

    it('fails item 1 without them, naming the example', async () => {
      await expect(
        run({ ...identified, settings: undefined }),
      ).rejects.toMatchObject({
        items: [1],
        message: expect.stringContaining('example identified: out differs'),
      });
    });

    it('fails item 6 for a settings key the schema lacks, naming the example', async () => {
      await expect(
        run({ ...identified, settings: { identify: true, idenitfy: true } }),
      ).rejects.toMatchObject({
        items: [6],
        message: expect.stringContaining(
          'example identified sets settings idenitfy, which the schema lacks',
        ),
      });
    });
  });

  it('fails a conditional send on item 10 only (it passes items 1 to 9)', async () => {
    await expect(
      conformance('destination', conditional, { profile: 'http', ...fixtures }),
    ).rejects.toMatchObject({
      items: [10],
    });
  });

  it('fails a floating send, listing every failed item in one error, item 3 among them', async () => {
    await expect(
      conformance('destination', floating, { profile: 'http', ...fixtures }),
    ).rejects.toThrow(/item 3\b/);
  });

  it('fails a destination that copies the vendor response into its message (item 7)', async () => {
    await expect(
      conformance('destination', echoing, { profile: 'http', ...fixtures }),
    ).rejects.toMatchObject({
      items: [7],
    });
  });

  it('fails a destination whose request escapes the fetch boundary (item 1)', async () => {
    await expect(
      conformance('destination', rawHttps, { profile: 'http', ...fixtures }),
    ).rejects.toMatchObject({
      items: expect.arrayContaining([1]),
    });
  });

  it('passes a batching destination that reports the failed entries (item 9)', async () => {
    await expect(
      conformance('destination', batching, { profile: 'http', ...fixtures }),
    ).resolves.toBeUndefined();
  });

  it('fails a batching destination that swallows a failed chunk (item 9)', async () => {
    await expect(
      conformance('destination', swallowing, { profile: 'http', ...fixtures }),
    ).rejects.toMatchObject({ items: [9] });
  });

  it('runs the push path of a destination that batches by default, and item 9 on its batch', async () => {
    await expect(
      conformance('destination', batchingByDefault, {
        profile: 'http',
        ...fixtures,
      }),
    ).resolves.toBeUndefined();
  });

  it('still fails item 9 for a default batch that hides a failed entry', async () => {
    await expect(
      conformance('destination', swallowingByDefault, {
        profile: 'http',
        ...fixtures,
      }),
    ).rejects.toMatchObject({ items: [9] });
  });

  describe('item 10 accepts a declared skip for a silent group rule', () => {
    const groupRule = { silent: true };
    const groupWithoutData: Flow.StepExample = {
      public: false,
      description: 'A group rule without a group sends nothing.',
      in: { name: 'company update' },
      mapping: groupRule,
      out: [],
    };
    const groupExamples: Flow.StepExamples = {
      ...fixtures.examples,
      groupWithData: {
        in: { name: 'company update', data: { group: 'acme' } },
        mapping: groupRule,
        out: [
          [
            'fetch',
            'https://127.0.0.1:9/e',
            { method: 'POST', body: '{"group":"acme"}' },
          ],
        ],
      },
      groupWithoutData,
    };

    it('passes with the declared skip, confirmed by its own run', async () => {
      await expect(
        conformance('destination', grouping, {
          profile: 'http',
          ...fixtures,
          examples: groupExamples,
        }),
      ).resolves.toBeUndefined();
    });

    it('fails item 10 without the declared skip', async () => {
      const { groupWithoutData: _, ...undeclared } = groupExamples;
      await expect(
        conformance('destination', grouping, {
          profile: 'http',
          ...fixtures,
          examples: undeclared,
        }),
      ).rejects.toMatchObject({ items: [10] });
    });

    // The declared skip carries the silent rule, so item 11 runs it too.
    it('fails items 10 and 11 when the declared skip sends when it runs', async () => {
      await expect(
        conformance('destination', grouping, {
          profile: 'http',
          ...fixtures,
          examples: {
            ...groupExamples,
            groupWithoutData: {
              ...groupWithoutData,
              in: { name: 'company update', custom: { group: 'acme' } },
            },
          },
        }),
      ).rejects.toMatchObject({
        items: [1, 10, 11],
        message: expect.stringContaining(
          'declared skip groupWithoutData: out differs',
        ),
      });
    });
  });

  it('fails a destination without a silent example on item 11 only', async () => {
    const { silent, ...examples } = fixtures.examples;
    await expect(
      conformance('destination', good, {
        profile: 'http',
        ...fixtures,
        examples,
      }),
    ).rejects.toMatchObject({ items: [11] });
  });

  it('fails a destination whose silent example makes its default call (item 11)', async () => {
    await expect(
      conformance(
        'destination',
        {
          ...good,
          push: async (event, context) => {
            await good.push(event, { ...context, rule: undefined });
          },
        },
        { profile: 'http', ...fixtures },
      ),
    ).rejects.toMatchObject({ items: [1, 11] });
  });

  it('fails a silent example that declares no out on item 11 only', async () => {
    const { out, ...silent } = fixtures.examples.silent;
    await expect(
      conformance('destination', good, {
        profile: 'http',
        ...fixtures,
        examples: { ...fixtures.examples, silent },
      }),
    ).rejects.toMatchObject({ items: [11] });
  });

  it("fails item 2 for a destination that logs its own line next to the collector's", async () => {
    await expect(
      conformance('destination', loud, { profile: 'http', ...fixtures }),
    ).rejects.toMatchObject({
      items: [2],
      message: expect.stringContaining(
        'HTTP 500 writes 2 ERROR lines for transport',
      ),
    });
  });

  it("fails item 2 for a destination that logs its own coded line next to the collector's", async () => {
    await expect(
      conformance('destination', loudCoded, { profile: 'http', ...fixtures }),
    ).rejects.toMatchObject({
      items: [2],
      message: expect.stringContaining(
        'HTTP 500 writes 2 ERROR lines for transport',
      ),
    });
  });

  it.each<[string, typeof good, string | undefined]>([
    [
      'fails item 2 for a request that ignores config.timeout',
      unbound,
      'a timed-out request stays open past config.timeout',
    ],
    ['passes item 2 for a request bound to config.timeout', good, undefined],
  ])('%s', async (_, step, problem) => {
    const run = conformance('destination', step, {
      profile: 'http',
      ...fixtures,
    });
    if (problem)
      await expect(run).rejects.toMatchObject({
        items: [2],
        message: `item 2: ${problem}`,
      });
    else await expect(run).resolves.toBeUndefined();
  });

  describe('a pending list names known problems by item and example', () => {
    const elsewhere: Flow.StepEffect = [
      'fetch',
      'https://127.0.0.1:9/other',
      { method: 'POST', body: '{"name":"page view"}' },
    ];
    // Two examples whose out names a call their run never makes (item 1).
    const differing: Flow.StepExamples = {
      ...fixtures.examples,
      pageView: { ...fixtures.examples.pageView, out: [elsewhere] },
      pageViewAgain: { ...fixtures.examples.pageView, out: [elsewhere] },
    };
    const both = [
      { item: 1, example: 'pageView' },
      { item: 1, example: 'pageViewAgain' },
    ];

    it.each<
      [
        string,
        typeof good,
        Flow.StepExamples,
        Array<{ item: number; example: string }>,
        { items: number[]; message: RegExp } | undefined,
      ]
    >([
      ['passes listed problems', good, differing, both, undefined],
      [
        "passes a listed problem that names no example ('*')",
        echoing,
        fixtures.examples,
        [{ item: 7, example: '*' }],
        undefined,
      ],
      [
        'fails an unlisted example beside a listed one of the same item',
        good,
        differing,
        [{ item: 1, example: 'pageView' }],
        { items: [1], message: /^item 1: example pageViewAgain: out differs/ },
      ],
      [
        'fails an unlisted problem of another item',
        echoing,
        differing,
        both,
        { items: [7], message: /^item 7: personal data reaches/ },
      ],
      [
        'fails a listed entry that no longer fails, naming it',
        good,
        fixtures.examples,
        [{ item: 1, example: 'pageView' }],
        {
          items: [1],
          message:
            /^item 1: pending entry \{ item: 1, example: 'pageView' \} no longer fails: remove it$/,
        },
      ],
      [
        "fails a named example under '*', and the '*' entry as stale",
        good,
        differing,
        [
          { item: 1, example: '*' },
          { item: 1, example: 'pageViewAgain' },
        ],
        {
          items: [1],
          message:
            /^item 1: example pageView: out differs.*, pending entry \{ item: 1, example: '\*' \} no longer fails: remove it$/,
        },
      ],
      [
        'fails an entry for an item the profile does not run',
        good,
        fixtures.examples,
        [{ item: 9, example: '*' }],
        {
          items: [9],
          message:
            /^item 9: pending entry \{ item: 9, example: '\*' \} no longer fails: remove it$/,
        },
      ],
    ])('%s', async (_, step, examples, pending, failure) => {
      const run = conformance('destination', step, {
        profile: 'http',
        ...fixtures,
        examples,
        pending,
      });
      if (failure)
        await expect(run).rejects.toMatchObject({
          items: failure.items,
          message: expect.stringMatching(failure.message),
        });
      else await expect(run).resolves.toBeUndefined();
    });
  });

  it('refuses fake timers with a clear message', async () => {
    jest.useFakeTimers();
    await expect(
      conformance('destination', good, { profile: 'http', ...fixtures }),
    ).rejects.toThrow(/real timers/);
    jest.useRealTimers();
  });
});

describe('conformance kit, other step kinds', () => {
  beforeEach(() => {
    jest.useRealTimers();
  });

  const root = fixtures.root;
  const schemaOf = (key: string) => ({
    type: 'object',
    properties: { [key]: { type: 'string' } },
    required: [key],
  });

  describe('transformer', () => {
    const options = {
      profile: 'transformer' as const,
      root,
      schema: schemaOf('salt'),
      settings: { salt: 's' },
      examples: {
        hashed: { in: { name: 'page view', user: { id: 'u1' } } },
        missingId: {
          public: false,
          description: 'An event without a user id cannot be hashed.',
          in: { name: 'page view' },
          out: [],
          outcome: { status: 'failed' as const, code: 'missing-input' },
        },
      },
    };

    it('passes a transformer whose required setting is only in its examples (items 2 and 4 still run with settings {})', async () => {
      const own = { settings: { salt: 's' } };
      await expect(
        conformance('transformer', hashing, {
          ...options,
          settings: {},
          examples: {
            hashed: { ...options.examples.hashed, ...own },
            missingId: { ...options.examples.missingId, ...own },
          },
        }),
      ).resolves.toBeUndefined();
    });

    it('passes a transformer that reports a missing input', async () => {
      await expect(
        conformance('transformer', hashing, options),
      ).resolves.toBeUndefined();
    });

    it('fails a transformer that drops a stripped event silently (item 10; item 2: its missing-input example does not hold)', async () => {
      await expect(
        conformance('transformer', dropping, options),
      ).rejects.toMatchObject({ items: [2, 10] });
    });
  });

  describe('transformer whose input is the ingest (item 10)', () => {
    const noRequest: Flow.StepExample = {
      public: false,
      description: 'An event without a request in its ingest is reported.',
      in: { name: 'page view' },
      out: [],
      outcome: { status: 'failed', code: 'missing-input' },
    };
    const ingestOptions = {
      profile: 'transformer' as const,
      root,
      schema: { type: 'object', properties: {} },
      settings: {},
      examples: {
        request: { in: { url: 'https://example.com/g/collect?en=page_view' } },
        noRequest,
      },
    };

    it('passes with a declared missing-input example the kit confirms', async () => {
      await expect(
        conformance('transformer', ingestDecoding, ingestOptions),
      ).resolves.toBeUndefined();
    });

    it('fails item 10 without that example', async () => {
      await expect(
        conformance('transformer', ingestDecoding, {
          ...ingestOptions,
          examples: { request: ingestOptions.examples.request },
        }),
      ).rejects.toMatchObject({
        items: [10],
        message: expect.stringContaining('no missing-input example'),
      });
    });

    it('fails a transformer that passes an event without the ingest on unchanged (items 2 and 10)', async () => {
      await expect(
        conformance('transformer', ingestPassing, ingestOptions),
      ).rejects.toMatchObject({
        items: [2, 10],
        message: expect.stringContaining(
          'item 10: example noRequest: out differs',
        ),
      });
    });
  });

  describe('store (socket profile)', () => {
    const values = new Map<string, Store.StoreValue>();
    // Counted, so a test cannot pass without the store reaching its client.
    const read = jest.fn(async (key: string) => values.get(key));
    const write = jest.fn(async (key: string, value: Store.StoreValue) => {
      values.set(key, value);
    });
    const client: Client = {
      read,
      write,
      remove: async (key) => {
        values.delete(key);
      },
    };
    const options = {
      profile: 'socket' as const,
      root,
      schema: schemaOf('bucket'),
      settings: { bucket: 'b' },
      env: {
        push: { client },
        simulation: ['call:client.read', 'call:client.write'],
      },
      examples: {
        write: { in: { operation: 'set', key: 'a', value: 'v' } },
        read: { in: { operation: 'get', key: 'a' } },
      },
    };

    it('passes a store that reports a failed read, through its env client', async () => {
      read.mockClear();
      write.mockClear();
      await expect(
        conformance('store', remote, options),
      ).resolves.toBeUndefined();
      expect(read).toHaveBeenCalled();
      expect(write).toHaveBeenCalled();
    });

    it('judges items 2 and 3 by the examples that reach the SDK (a refused key reaches none)', async () => {
      read.mockClear();
      await expect(
        conformance('store', remote, {
          ...options,
          examples: {
            ...options.examples,
            refused: { in: { operation: 'get', key: '../../etc/passwd' } },
          },
        }),
      ).resolves.toBeUndefined();
      expect(read).toHaveBeenCalled();
    });

    it('fails items 2 and 3 when no example of an operation reaches the SDK', async () => {
      await expect(
        conformance('store', remote, {
          ...options,
          examples: {
            write: options.examples.write,
            refused: { in: { operation: 'get', key: '../../etc/passwd' } },
          },
        }),
      ).rejects.toMatchObject({
        items: [2, 3],
        message: expect.stringContaining('no example of get reaches the SDK'),
      });
    });

    it("runs each operation with its example's own settings (item 7: a value logged only then)", async () => {
      const schema = {
        type: 'object',
        properties: {
          bucket: { type: 'string' },
          verbose: { type: 'boolean' },
        },
        required: ['bucket'],
      };
      const run = (verbose?: boolean) =>
        conformance('store', verboseStore, {
          ...options,
          schema,
          examples: {
            write: { ...options.examples.write, settings: { verbose } },
            read: options.examples.read,
          },
        });
      await expect(run(false)).resolves.toBeUndefined();
      await expect(run(true)).rejects.toMatchObject({
        items: [7],
        message: expect.stringContaining(
          'item 7: personal data reaches the log line "writing"',
        ),
      });
    });

    it('fails a store that turns its client rejection into a miss (item 2)', async () => {
      read.mockClear();
      await expect(
        conformance('store', missing, options),
      ).rejects.toMatchObject({
        items: [2],
        message: expect.stringContaining(
          'a rejected SDK call on get is not reported',
        ),
      });
      expect(read).toHaveBeenCalled();
    });
  });

  describe('source', () => {
    const isEvent = (value: unknown): value is WalkerOS.DeepPartialEvent =>
      isObject(value) && typeof value.name === 'string';
    const createTrigger: Trigger.CreateFn = async (config) => {
      let flow: Trigger.FlowHandle | undefined;
      return {
        get flow() {
          return flow;
        },
        trigger: () => async (content) => {
          if (!flow) {
            const started = await startFlow(config);
            flow = { collector: started.collector, elb: started.elb };
          }
          if (isEvent(content)) await flow.collector.sources.step.push(content);
        },
      };
    };
    const options = {
      profile: 'source' as const,
      root,
      schema: schemaOf('path'),
      settings: { path: '/collect' },
      createTrigger,
      examples: {
        event: { in: { name: 'page view', data: { title: 'Home' } } },
      },
    };

    it('passes a source that keeps its input out of the logs', async () => {
      await expect(
        conformance('source', forwarding, options),
      ).resolves.toBeUndefined();
    });

    it('runs each example with its own settings (item 7: input logged only then)', async () => {
      const schema = {
        type: 'object',
        properties: { path: { type: 'string' }, verbose: { type: 'boolean' } },
        required: ['path'],
      };
      const run = (verbose: boolean) =>
        conformance('source', verboseSource, {
          ...options,
          schema,
          examples: {
            event: { ...options.examples.event, settings: { verbose } },
          },
        });
      await expect(run(false)).resolves.toBeUndefined();
      await expect(run(true)).rejects.toMatchObject({ items: [7] });
    });

    it('fails a source that logs its input (item 7)', async () => {
      await expect(
        conformance('source', chatty, options),
      ).rejects.toMatchObject({ items: [7] });
    });

    it('fails item 1 for an example whose run throws, naming the example', async () => {
      const throwing: Trigger.CreateFn = async (config) => {
        const instance = await createTrigger(config);
        return {
          get flow() {
            return instance.flow;
          },
          trigger: (type, triggerOptions) => async (content) => {
            if (!isEvent(content))
              throw new Error('the trigger takes an event');
            return instance.trigger(type, triggerOptions)(content);
          },
        };
      };
      await expect(
        conformance('source', forwarding, {
          ...options,
          createTrigger: throwing,
          examples: { ...options.examples, broken: { in: 'no event' } },
        }),
      ).rejects.toMatchObject({
        items: [1],
        message: expect.stringContaining(
          'example broken: its run throws: the trigger takes an event',
        ),
      });
    });
  });
});

describe('conformance kit, vendor-global profile', () => {
  beforeEach(() => {
    jest.useRealTimers();
  });

  const vendor: Vendor = {
    init: () => undefined,
    track: () => undefined,
    consent: () => undefined,
  };
  const event = { name: 'page view', data: { title: 'Home' } };
  const examples: Flow.StepExamples = {
    pageView: { in: event, out: [['vendor.track', 'page view', 'docs']] },
    silent: {
      public: false,
      description: 'A silent rule calls nothing.',
      in: event,
      mapping: { silent: true },
      out: [],
    },
    unreachable: {
      public: false,
      description: 'The vendor call fails.',
      in: event,
      respond: { error: 'network' },
      out: [['vendor.track', 'page view', 'docs']],
      outcome: { status: 'failed', code: 'transport' },
    },
    revoke: {
      command: 'consent',
      in: { marketing: false },
      out: [['vendor.consent', false]],
    },
  };
  const options = {
    profile: 'vendor-global' as const,
    root: fixtures.root,
    withoutMinimal: fixtures.withoutMinimal,
    schema: {
      type: 'object',
      properties: { site: { type: 'string' }, mirror: { type: 'string' } },
    },
    settings: { site: 'docs' },
    env: {
      push: { vendor },
      simulation: ['call:vendor.track', 'call:vendor.consent'],
    },
    examples,
    page: blankPage,
  };

  it('refuses a browser profile without a page', async () => {
    const { page, ...withoutPage } = options;
    await expect(
      conformance('destination', vendorGlobal, withoutPage),
    ).rejects.toThrow(
      'profile vendor-global runs on a page: pass page from @walkeros/web-core/dev',
    );
    await expect(
      conformance('destination', vendorGlobal, {
        ...withoutPage,
        profile: 'web-sdk',
      }),
    ).rejects.toThrow(
      'profile web-sdk runs on a page: pass page from @walkeros/web-core/dev',
    );
  });

  it('passes a vendor destination that passes consent to the vendor', async () => {
    await expect(
      conformance('destination', vendorGlobal, options),
    ).resolves.toBeUndefined();
  });

  describe('item 12 checks that the minimal example loads the vendor script', () => {
    let root: string;

    beforeAll(() => {
      root = publishingRoot();
    });

    afterAll(() => rmSync(root, { recursive: true, force: true }));

    const onPage = { ...options, page: scriptPage, withoutMinimal: undefined };
    // The schema requires nothing, so the minimal example sets nothing.
    const minimal: Flow.MinimalExample = { settings: {} };
    /** The items a run fails: the fixture reports no failed script, so item 2 fails by design. */
    const failedItems = (run: Promise<void>): Promise<number[]> =>
      run.then(
        () => [],
        (error: unknown) => {
          if (error instanceof ConformanceError) return error.items;
          throw error;
        },
      );

    it('fails item 12 for a minimal example without the loadScript its step needs', async () => {
      await expect(
        conformance('destination', scriptLoading, {
          ...onPage,
          root,
          minimal,
        }),
      ).rejects.toThrow(
        'item 12: the minimal example loads no vendor script: the step loads it only with config.loadScript',
      );
    });

    it('passes item 12 for a minimal example with loadScript', async () => {
      await expect(
        failedItems(
          conformance('destination', scriptLoading, {
            ...onPage,
            root,
            minimal: { ...minimal, config: { loadScript: true } },
          }),
        ),
      ).resolves.not.toContain(12);
    });

    it('passes a step that never inserts a script (the site loads it)', async () => {
      await expect(
        conformance('destination', vendorGlobal, { ...onPage, root, minimal }),
      ).resolves.toBeUndefined();
    });
  });

  describe('a destination whose init calls its vendor', () => {
    const tracked = {
      ...options.env,
      simulation: [...options.env.simulation, 'call:vendor.init'],
    };
    const consented = { ...event, consent: { marketing: true } };
    const initExamples: Flow.StepExamples = {
      pageView: { ...examples.pageView, in: consented },
      silent: { ...examples.silent, in: consented },
      // The vendor does not start: init fails before any push call.
      unreachable: {
        ...examples.unreachable,
        in: consented,
        description: 'The vendor does not start: init reports it.',
        out: [],
        outcome: { status: 'failed', code: 'vendor-not-ready' },
      },
      // Grants marketing (the init runs inside it), revokes functional.
      revoke: {
        command: 'consent',
        in: { marketing: true, functional: false },
        out: [['vendor.consent', true]],
      },
    };
    const initOptions = { ...options, env: tracked, examples: initExamples };
    // Ungated, the same failure: the vendor does not start, init reports it.
    const atLoadExamples: Flow.StepExamples = {
      ...examples,
      unreachable: { ...initExamples.unreachable, in: event },
    };

    describe('an init example (no in): its out is the calls init makes with its own settings', () => {
      const init: Flow.StepExample = {
        settings: { site: 'shop' },
        out: [['vendor.init', 'shop']],
      };
      const run = (example: Flow.StepExample) =>
        conformance('destination', initCalling, {
          ...initOptions,
          examples: { ...initExamples, init: example },
        });

      it('passes item 1 when the out is the init calls', async () => {
        await expect(run(init)).resolves.toBeUndefined();
      });

      it('runs it on its own settings alone: a run setting would add an init call', async () => {
        await expect(
          conformance('destination', initCalling, {
            ...initOptions,
            settings: { site: 'docs', mirror: 'archive' },
            examples: { ...initExamples, init },
          }),
        ).resolves.toBeUndefined();
      });

      it('fails item 1 for another out, naming the example', async () => {
        await expect(
          run({ ...init, out: [['vendor.init', 'docs']] }),
        ).rejects.toMatchObject({
          items: [1],
          message: expect.stringContaining('example init: out differs'),
        });
      });

      it('compares an init failure with its declared outcome', async () => {
        // The vendor does not start: init throws vendor-not-ready.
        const failing: Flow.StepExample = {
          ...init,
          public: false,
          description: 'The vendor does not start: init reports it.',
          respond: { error: 'network' },
          outcome: { status: 'failed', code: 'vendor-not-ready' },
        };
        await expect(run(failing)).resolves.toBeUndefined();
        await expect(
          run({ ...failing, outcome: undefined }),
        ).rejects.toMatchObject({
          items: [1],
          message: expect.stringContaining(
            'example init: failed with vendor-not-ready but declares no outcome',
          ),
        });
      });
    });

    it('leaves the init calls of a destination initialized inside an input out of its effects (items 2, 8 and 11 pass)', async () => {
      await expect(
        conformance('destination', initCalling, initOptions),
      ).resolves.toBeUndefined();
    });

    it('passes web-sdk and fails item 5 only under sdk-env when init starts the SDK at page load', async () => {
      // Without a consent gate the collector initializes it inside startFlow.
      const atLoad = { ...initCalling, config: {} };
      const atLoadOptions = {
        ...options,
        env: tracked,
        examples: atLoadExamples,
      };
      await expect(
        conformance('destination', atLoad, {
          ...atLoadOptions,
          profile: 'web-sdk',
        }),
      ).resolves.toBeUndefined();
      await expect(
        conformance('destination', atLoad, {
          ...atLoadOptions,
          profile: 'sdk-env',
        }),
      ).rejects.toMatchObject({
        items: [5],
        message: expect.stringMatching(/item 5: init makes 1 /),
      });
    });

    it('counts item 2 over the session: an init that fails inside startFlow writes the one ERROR line', async () => {
      const atLoad = { ...initCalling, config: {} };
      await expect(
        conformance('destination', atLoad, {
          ...options,
          env: tracked,
          examples: atLoadExamples,
          profile: 'web-sdk',
        }),
      ).resolves.toBeUndefined();
    });

    it('fails item 2 for a destination that swallows a failed start and a failed call', async () => {
      await expect(
        conformance('destination', swallowingSdk, {
          ...options,
          env: tracked,
          profile: 'web-sdk',
        }),
      ).rejects.toMatchObject({
        items: [1, 2],
        message: expect.stringContaining('a rejected SDK call is not reported'),
      });
    });

    it('still counts the init calls for item 5', async () => {
      await expect(
        conformance('destination', initCalling, {
          ...initOptions,
          profile: 'sdk-env',
        }),
      ).rejects.toMatchObject({
        items: [5],
        message: expect.stringMatching(/item 5: init makes 1 /),
      });
    });
  });

  describe('item 8 runs a revoke gated on its keys, granted first (I1)', () => {
    it('passes a destination that passes the revocation to its vendor', async () => {
      await expect(
        conformance('destination', consentAware, options),
      ).resolves.toBeUndefined();
    });

    it('fails item 8 when the revoke example leaves the vendor call out', async () => {
      await expect(
        conformance('destination', consentAware, {
          ...options,
          examples: {
            ...examples,
            revoke: {
              ...examples.revoke,
              description: 'No consent call.',
              out: [],
            },
          },
        }),
      ).rejects.toMatchObject({ items: [1, 8] });
    });

    it('fails item 8 for a destination that revokes on the grant too', async () => {
      await expect(
        conformance('destination', alwaysRevoking, options),
      ).rejects.toMatchObject({
        items: [1, 8],
        message: expect.stringContaining("the grant makes the revoke's calls"),
      });
    });

    it('fails item 8 for a destination that ignores the revocation', async () => {
      await expect(
        conformance('destination', consentIgnoring, options),
      ).rejects.toMatchObject({
        items: [1, 8],
        message: expect.stringContaining(
          'item 8: example revoke: out differs: expected [["vendor.consent",false]], got []',
        ),
      });
    });
  });

  it('fails a consent revoke example that declares no out on item 8 only', async () => {
    const { out, ...revoke } = examples.revoke;
    await expect(
      conformance('destination', vendorGlobal, {
        ...options,
        examples: { ...examples, revoke },
      }),
    ).rejects.toMatchObject({ items: [8] });
  });
});

describe('conformance kit, item 4 with alternatives (anyOf)', () => {
  beforeEach(() => {
    jest.useRealTimers();
  });

  const event = { name: 'page view', data: { title: 'Home' } };
  const examples: Flow.StepExamples = {
    pageView: {
      in: event,
      out: [
        [
          'fetch',
          'https://127.0.0.1:9/collect',
          { method: 'POST', body: '{"id":"G-1","name":"page view"}' },
        ],
      ],
    },
    silent: {
      public: false,
      description: 'A silent rule sends nothing.',
      in: event,
      mapping: { silent: true },
      out: [],
    },
  };
  const options = {
    profile: 'http' as const,
    root: fixtures.root,
    withoutMinimal: fixtures.withoutMinimal,
    settings: { ga4: { measurementId: 'G-1' } },
    schema: {
      type: 'object',
      properties: {
        ga4: {
          type: 'object',
          properties: { measurementId: { type: 'string' } },
        },
        ads: {
          type: 'object',
          properties: { conversionId: { type: 'string' } },
        },
      },
      anyOf: [
        {
          required: ['ga4'],
          properties: { ga4: { required: ['measurementId'] } },
        },
        {
          required: ['ads'],
          properties: { ads: { required: ['conversionId'] } },
        },
      ],
    },
    examples,
  };

  it('passes an init error that names a key of every alternative', async () => {
    await expect(
      conformance('destination', eitherId, options),
    ).resolves.toBeUndefined();
  });

  it('fails item 4 only when the init error names no key of one alternative', async () => {
    await expect(
      conformance('destination', ga4Only, options),
    ).rejects.toMatchObject({
      items: [4],
      message: expect.stringContaining(
        'names no key of the alternative ads.conversionId',
      ),
    });
  });

  it('still counts a schema whose alternative requires nothing as requiring nothing', async () => {
    const anyOf = [...options.schema.anyOf, { properties: {} }];
    await expect(
      conformance('destination', eitherId, {
        ...options,
        schema: { ...options.schema, anyOf },
      }),
    ).rejects.toMatchObject({
      items: [4],
      message: expect.stringContaining('although the schema requires nothing'),
    });
  });
});

describe('conformance kit, item 12: the minimal example delivers', () => {
  beforeEach(() => {
    jest.useRealTimers();
  });

  let root: string;

  beforeAll(() => {
    root = publishingRoot();
  });

  afterAll(() => rmSync(root, { recursive: true, force: true }));

  const minimal: Flow.MinimalExample = { settings: fixtures.settings };
  /** The fixtures on a root that publishes its minimal example. */
  const publishing = () => ({
    profile: 'http' as const,
    ...fixtures,
    root,
    withoutMinimal: undefined,
  });

  it('passes a minimal example whose settings deliver the public example', async () => {
    await expect(
      conformance('destination', good, { ...publishing(), minimal }),
    ).resolves.toBeUndefined();
  });

  it('fails item 12 only for a minimal example that lacks a required key, naming it', async () => {
    await expect(
      conformance('destination', good, {
        ...publishing(),
        minimal: { settings: {} },
      }),
    ).rejects.toMatchObject({
      items: [12],
      message: expect.stringContaining(
        'item 12: the minimal example lacks the required url',
      ),
    });
  });

  it('fails item 12 only for a minimal example that sets a key the schema does not require', async () => {
    await expect(
      conformance('destination', good, {
        ...publishing(),
        minimal: { settings: { ...fixtures.settings, extra: 'x' } },
      }),
    ).rejects.toMatchObject({
      items: [12],
      message: expect.stringContaining(
        'item 12: the minimal example sets extra, which neither the schema nor its config requires',
      ),
    });
  });

  describe('a key init requires only under the config (loadScript)', () => {
    const siteOptions = () => ({
      ...publishing(),
      schema: {
        type: 'object',
        properties: { url: { type: 'string' }, siteId: { type: 'string' } },
        required: ['url'],
        additionalProperties: false,
      },
    });
    const settings = { ...fixtures.settings, siteId: '1' };

    it('passes a minimal example that sets it with that config', async () => {
      await expect(
        conformance('destination', siteScript, {
          ...siteOptions(),
          minimal: { settings, config: { loadScript: true } },
        }),
      ).resolves.toBeUndefined();
    });

    it('fails item 12 for the same settings without that config', async () => {
      await expect(
        conformance('destination', siteScript, {
          ...siteOptions(),
          minimal: { settings },
        }),
      ).rejects.toMatchObject({
        items: [12],
        message: expect.stringContaining(
          'item 12: the minimal example sets siteId, which neither the schema nor its config requires',
        ),
      });
    });
  });

  it('fails item 12 when the minimal example sets no alternative', async () => {
    await expect(
      conformance('destination', eitherId, {
        profile: 'http',
        root,
        examples: fixtures.examples,
        settings: { ga4: { measurementId: 'G-1' } },
        schema: {
          type: 'object',
          properties: { ga4: { type: 'object' }, ads: { type: 'object' } },
          anyOf: [{ required: ['ga4'] }, { required: ['ads'] }],
        },
        minimal: { settings: {} },
      }),
    ).rejects.toMatchObject({
      message: expect.stringContaining(
        'item 12: the minimal example sets no alternative of ga4 or ads',
      ),
    });
  });

  it('fails item 12 for a minimal example that sends nothing', async () => {
    const anonymous = { name: 'page view', data: { title: 'Home' } };
    await expect(
      conformance('destination', conditional, {
        ...publishing(),
        examples: {
          pageView: { ...fixtures.examples.pageView, in: anonymous },
          silent: { ...fixtures.examples.silent, in: anonymous },
        },
        minimal,
      }),
    ).rejects.toMatchObject({
      items: expect.arrayContaining([12]),
      message: expect.stringContaining(
        'item 12: the minimal example sends nothing',
      ),
    });
  });

  describe('runs the minimal example as published', () => {
    let webRoot: string;

    beforeAll(() => {
      webRoot = publishingRoot({
        name: 'kit-fixture-destination',
        version: '1.0.0',
        walkerOS: { type: 'destination', platform: ['web'] },
      });
    });

    afterAll(() => rmSync(webRoot, { recursive: true, force: true }));

    /** The fetch the good fixture makes for an event of this name. */
    const fetchOut = (name: string): Flow.StepOut => [
      [
        'fetch',
        fixtures.settings.url,
        { method: 'POST', body: JSON.stringify({ name }) },
      ],
    ];
    // Each public example delivers through its own mapping only.
    const mappedExamples: Flow.StepExamples = {
      productView: {
        in: { name: 'product view', data: { id: 'SKU-1' } },
        mapping: { name: 'pv-product' },
        out: fetchOut('pv-product'),
      },
      pageView: {
        ...fixtures.examples.pageView,
        mapping: { name: 'pv' },
        out: fetchOut('pv'),
      },
      silent: fixtures.examples.silent,
    };

    it('fails item 12 when only an example mapping delivers', async () => {
      await expect(
        conformance('destination', mappedOnly, {
          ...publishing(),
          examples: mappedExamples,
          minimal: { settings: fixtures.settings },
        }),
      ).rejects.toMatchObject({
        items: [12],
        message: expect.stringContaining(
          'item 12: the minimal example fails missing-input: no rule',
        ),
      });
    });

    it('passes item 12 on the first public example the minimal example delivers (R1)', async () => {
      await expect(
        conformance('destination', mappedOnly, {
          ...publishing(),
          examples: mappedExamples,
          minimal: {
            settings: fixtures.settings,
            config: { mapping: { page: { view: { name: 'pv' } } } },
          },
        }),
      ).resolves.toBeUndefined();
    });

    it('keeps a setting without which the minimal example delivers nothing (R2)', async () => {
      const settings = { ...fixtures.settings, pageViewEvent: 'pv' };
      const options = {
        ...publishing(),
        schema: {
          type: 'object',
          properties: {
            url: { type: 'string' },
            pageViewEvent: { type: 'string' },
          },
          required: ['url'],
          additionalProperties: false,
        },
        settings,
      };
      await expect(
        conformance('destination', namedView, {
          ...options,
          minimal: { settings },
        }),
      ).resolves.toBeUndefined();
      await expect(
        conformance('destination', namedView, {
          ...options,
          minimal: { settings: { ...settings, extra: 'x' } },
        }),
      ).rejects.toMatchObject({
        items: [12],
        message: expect.stringContaining(
          'item 12: the minimal example sets extra, which neither the schema nor its config requires',
        ),
      });
    });

    it.each<[string, () => string]>([
      ['in its own consent on a server package', () => root],
      ['by a walker consent on a web package', () => webRoot],
    ])(
      'grants the minimal example gate before its runs, %s',
      async (_, rootOf) => {
        await expect(
          conformance('destination', good, {
            ...publishing(),
            root: rootOf(),
            minimal: {
              settings: fixtures.settings,
              config: { consent: { marketing: true } },
            },
          }),
        ).resolves.toBeUndefined();
      },
    );

    it('pushes with the ingest a server source maps, on a server package only', async () => {
      const failedItems = async (packageRoot: string) => {
        const error: unknown = await conformance('destination', clientOnly, {
          ...publishing(),
          root: packageRoot,
          minimal: { settings: fixtures.settings },
        }).catch((caught: unknown) => caught);
        return error instanceof ConformanceError
          ? { items: error.items, message: error.message }
          : { items: [], message: '' };
      };
      expect((await failedItems(root)).items).not.toContain(12);
      const web = await failedItems(webRoot);
      expect(web.items).toContain(12);
      expect(web.message).toContain(
        'item 12: the minimal example fails missing-input',
      );
    });
  });

  it("plants item 7's canary in a secret setting after an example's own settings are applied", async () => {
    const examples: Flow.StepExamples = {
      pageView: {
        ...fixtures.examples.pageView,
        settings: { url: fixtures.settings.url },
      },
      silent: fixtures.examples.silent,
    };
    await expect(
      conformance('destination', settingLogging, {
        ...publishing(),
        examples,
        minimal: { settings: fixtures.settings, secrets: { url: 'KIT_URL' } },
      }),
    ).rejects.toMatchObject({
      items: [7],
      message: expect.stringContaining(
        'item 7: personal data reaches the log line "sending"',
      ),
    });
  });

  it('fails item 7 for a destination that logs a setting the minimal example names as a secret', async () => {
    const secret: Flow.MinimalExample = {
      settings: fixtures.settings,
      secrets: { url: 'KIT_URL' },
    };
    await expect(
      conformance('destination', settingLogging, {
        ...publishing(),
        minimal: secret,
      }),
    ).rejects.toMatchObject({
      items: [7],
      message: expect.stringContaining(
        'item 7: personal data reaches the log line "sending"',
      ),
    });
    await expect(
      conformance('destination', good, { ...publishing(), minimal: secret }),
    ).resolves.toBeUndefined();
  });

  describe('a package with two exports', () => {
    let root: string;

    beforeAll(() => {
      root = publishingRoot({
        name: 'kit-fixture-exports',
        version: '1.0.0',
        walkerOS: {
          type: 'destination',
          platform: ['server'],
          exports: { good: 'Delivers', other: 'Another export' },
        },
      });
    });

    afterAll(() => rmSync(root, { recursive: true, force: true }));

    it('fails item 12 naming the export without a minimal example', async () => {
      await expect(
        conformance('destination', good, {
          profile: 'http',
          ...fixtures,
          root,
          withoutMinimal: undefined,
          exportName: 'good',
          exportExamples: { good: { minimal }, other: {} },
        }),
      ).rejects.toMatchObject({
        items: [12],
        message: expect.stringContaining(
          'item 12: export other has no minimal example',
        ),
      });
    });

    it('passes when every export has its minimal example', async () => {
      await expect(
        conformance('destination', good, {
          profile: 'http',
          ...fixtures,
          root,
          withoutMinimal: undefined,
          exportName: 'good',
          exportExamples: { good: { minimal }, other: { minimal } },
        }),
      ).resolves.toBeUndefined();
    });
  });
});

describe('conformance kit, item 12 runs for every destination', () => {
  beforeEach(() => {
    jest.useRealTimers();
  });

  let root: string;

  beforeAll(() => {
    root = publishingRoot();
  });

  afterAll(() => rmSync(root, { recursive: true, force: true }));

  const minimal: Flow.MinimalExample = { settings: fixtures.settings };
  // The fixture package publishes no minimal example; root does.
  const options = { profile: 'http' as const, ...fixtures };

  it('fails item 12 for a test that passes neither minimal nor withoutMinimal', async () => {
    await expect(
      conformance('destination', good, {
        ...options,
        withoutMinimal: undefined,
      }),
    ).rejects.toMatchObject({
      items: [12],
      message: expect.stringContaining(
        'item 12: no minimal example: pass minimal (examples.minimal, published from src/examples/minimal.ts), or withoutMinimal with the reason the package has none',
      ),
    });
  });

  it('passes withoutMinimal with a reason for a package that publishes no minimal example', async () => {
    await expect(
      conformance('destination', good, options),
    ).resolves.toBeUndefined();
  });

  it('fails withoutMinimal for a package that publishes its minimal example', async () => {
    await expect(
      conformance('destination', good, { ...options, root }),
    ).rejects.toMatchObject({
      items: [12],
      message: expect.stringContaining(
        'item 12: the package publishes examples/minimal.ts, so its docs render a quickstart this test never runs: pass minimal instead of withoutMinimal',
      ),
    });
  });

  it('fails a minimal example the package does not publish', async () => {
    await expect(
      conformance('destination', good, {
        ...options,
        withoutMinimal: undefined,
        minimal,
      }),
    ).rejects.toMatchObject({
      items: [12],
      message: expect.stringContaining(
        'item 12: the minimal example is not published: put it in src/examples/minimal.ts (per export: src/<export>/examples/minimal.ts) and re-export it as examples.minimal',
      ),
    });
  });

  it('fails a test that passes both a minimal example and withoutMinimal', async () => {
    await expect(
      conformance('destination', good, { ...options, root, minimal }),
    ).rejects.toMatchObject({
      items: [12],
      message: expect.stringContaining(
        'item 12: the test passes both a minimal example and withoutMinimal: keep one',
      ),
    });
  });

  it('fails withoutMinimal without a reason', async () => {
    await expect(
      conformance('destination', good, { ...options, withoutMinimal: ' ' }),
    ).rejects.toMatchObject({
      items: [12],
      message: expect.stringContaining(
        'item 12: withoutMinimal needs the reason the package has no minimal example',
      ),
    });
  });
});
