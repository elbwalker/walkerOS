import type { WalkerOS } from '@walkeros/core';
import { createMockLogger, getEvent } from '@walkeros/core';
import { applyExample, expectSimulationResolves } from '@walkeros/core/dev';
import { startFlow, wrapEnv } from '@walkeros/collector';
import { examples } from '../dev';
import type { CapturedFile, SpyEnv, SpyState } from '../examples/env';
import type { Env, FileWriteStream } from '../types';

// Build-time version define (jest injects the package version). The collector
// stamps source.release with this on push, so the expected JSONL must track it
// rather than a literal, else it breaks when the fixed version group is bumped.
declare const __VERSION__: string;

/**
 * Build a fresh spy env per test. The exported `examples.env.push` shares
 * its internal state map across all tests because `clone` deep-copies the
 * object but not the closures behind `createWriteStream`. This factory
 * gives each test its own isolated captured-file state.
 */
function makeSpyEnv(): SpyEnv {
  const state: SpyState = {
    captured: new Map(),
    mkdirCalls: [],
  };
  return {
    _spy: state,
    fs: {
      createWriteStream: (path) => {
        const existing = state.captured.get(path);
        const file: CapturedFile = existing ?? {
          filename: path,
          lines: [],
          ended: false,
        };
        if (!existing) state.captured.set(path, file);
        const stream: FileWriteStream = {
          write(chunk, callback) {
            file.lines.push(chunk);
            callback();
            return true;
          },
          end() {
            file.ended = true;
          },
        };
        return stream;
      },
      mkdir: async (path) => {
        state.mkdirCalls.push(path);
      },
    },
  };
}

type CallRecord = [string, ...unknown[]];
type ExpectedOut = CallRecord | CallRecord[];

function flatten(out: unknown): CallRecord[] {
  if (!Array.isArray(out) || out.length === 0) return [];
  if (typeof out[0] === 'string') return [out as CallRecord];
  return out as CallRecord[];
}

describe('@walkeros/server-destination-file step examples', () => {
  // Non-public examples (silent) run in the conformance test.
  const published = Object.entries(examples.step).filter(
    ([, example]) => example.public !== false,
  );

  it.each(published)('%s', async (_name, example) => {
    const inEvent = example.in as WalkerOS.Event;

    const env = makeSpyEnv();

    const dest = jest.requireActual('../').default;
    const { elb } = await startFlow();

    // FileSettingsJson is the serialisable view of Settings;
    // walkerOS resolves `$code:` fn strings at flow start.
    // `elb(...)` accepts a generic Config whose settings is `unknown`.
    const { settings, config } = applyExample(example);
    elb('walker destination', {
      code: { ...dest, env },
      config: { ...config, settings },
    });

    await elb(inEvent);

    // Convert the spy's per-file capture into intent-level call tuples:
    // one ['fs.writeFile', filename, line] per write. The destination uses
    // a persistent createWriteStream handle internally; we aggregate to the
    // logical intent per the design doc.
    const actual: CallRecord[] = [];
    for (const [filename, captured] of env._spy.captured.entries()) {
      for (const line of captured.lines) {
        actual.push(['fs.writeFile', filename, line]);
      }
    }

    const expected = flatten(example.out as ExpectedOut).map(
      (call): CallRecord => {
        // The jsonl default case uses a 'jsonl:event' placeholder for the
        // line. Expand it here using the framework contract:
        // JSONL = JSON.stringify(event) + '\n'. This is the only place
        // tests derive expected output for the default format.
        if (call[2] === 'jsonl:event') {
          // elb(example.in) pushes the event through an unconfigured collector,
          // which appends source.release = { [platform ?? 'default']: __VERSION__ }
          // as the last source key. Mirror that so the expected JSONL matches
          // the written (post-collector) event byte-for-byte.
          const src = inEvent.source ?? {};
          const releaseKey = src.platform ?? 'default';
          const stamped = {
            ...inEvent,
            source: { ...src, release: { [releaseKey]: __VERSION__ } },
          };
          return [call[0], call[1], JSON.stringify(stamped) + '\n'];
        }
        return call;
      },
    );

    expect(actual).toEqual(expected);
  });

  it('rejects missing filename in init', async () => {
    const dest = jest.requireActual('../').default;
    const env = makeSpyEnv();
    const logger = createMockLogger();
    await expect(
      dest.init({
        id: 'test-missing-filename',
        config: { settings: {} },
        env,
        logger,
      }),
    ).rejects.toThrow(/filename/i);
  });

  it('rejects tsv without fields in init', async () => {
    const dest = jest.requireActual('../').default;
    const env = makeSpyEnv();
    const logger = createMockLogger();
    await expect(
      dest.init({
        id: 'test-tsv-no-fields',
        config: { settings: { filename: 'a.tsv', format: 'tsv' } },
        env,
        logger,
      }),
    ).rejects.toThrow(/fields/i);
  });

  it.each([
    ['jsonl', {}],
    ['csv', { format: 'csv', fields: ['name', 'user.email'] }],
  ])('leaves a removed field out of the line (%s)', async (_, format) => {
    const env = makeSpyEnv();
    const { elb } = await startFlow();
    elb('walker destination', {
      code: { ...jest.requireActual('../').default, env },
      config: {
        settings: { filename: 'events.out', ...format },
        mapping: { product: { view: { remove: ['user.email'] } } },
      },
    });

    await elb(
      getEvent('product view', { user: { email: 'person@example.com' } }),
    );

    const lines = [...env._spy.captured.values()].flatMap((f) => f.lines);
    expect(lines).toHaveLength(1);
    expect(lines[0]).toContain('product view');
    expect(lines[0]).not.toContain('person@example.com');
  });

  it('declares simulation paths that resolve', () =>
    expectSimulationResolves(examples.env));

  it('records each written line through the simulation paths', async () => {
    const dest = jest.requireActual('../').default;
    const { wrappedEnv, calls } = wrapEnv({
      ...makeSpyEnv(),
      simulation: examples.env.simulation,
    });
    const fs = wrappedEnv.fs;
    if (!isFs(fs)) throw new Error('fs mock missing');
    const env: Env = { fs };

    const { elb } = await startFlow();
    elb('walker destination', {
      code: { ...dest, env },
      config: { settings: { filename: 'events.jsonl' } },
    });
    await elb({ name: 'page view', data: { title: 'Home' } });

    expect(calls.map((c) => c.fn)).toEqual(['fs.createWriteStream.write']);
    const [line] = calls[0].args;
    if (typeof line !== 'string') throw new Error('line not a string');
    expect(JSON.parse(line)).toMatchObject({
      name: 'page view',
      data: { title: 'Home' },
    });
  });
});

function isFs(value: unknown): value is NonNullable<Env['fs']> {
  return (
    typeof value === 'object' &&
    value !== null &&
    'createWriteStream' in value &&
    typeof value.createWriteStream === 'function' &&
    'mkdir' in value &&
    typeof value.mkdir === 'function'
  );
}
