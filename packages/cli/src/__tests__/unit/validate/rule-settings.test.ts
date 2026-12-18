// A destination's rule settings (`config.mapping.<entity>.<action>.settings`)
// and an object `config.setup` are checked against the package's published
// `mapping` and `setup` schemas: an unknown key is an error where the schema
// is closed, any other finding a warning of the whole-file run.

import { describe, it, expect, beforeAll, afterAll } from '@jest/globals';
import * as fs from 'fs';
import * as os from 'os';
import * as path from 'path';
import type { Flow } from '@walkeros/core';
import { validate } from '../../../commands/validate/index.js';
import type { ValidateResult } from '../../../commands/validate/types.js';

const MAIN = {
  type: 'object',
  required: ['projectId'],
  properties: { projectId: { type: 'string' } },
  additionalProperties: false,
};
const MAPPING = {
  type: 'object',
  properties: { topic: { type: 'string' } },
  additionalProperties: false,
};
const SETUP = {
  type: 'object',
  properties: { partitions: { type: 'number' } },
  additionalProperties: false,
};

const AT = 'flows.a.destinations.x.config';

describe('validate checks rule settings and setup options', () => {
  let dir = '';

  function writePackage(name: string, schemas: Record<string, unknown>) {
    const pkgDir = path.join(dir, name);
    fs.mkdirSync(path.join(pkgDir, 'dist'), { recursive: true });
    fs.writeFileSync(
      path.join(pkgDir, 'package.json'),
      JSON.stringify({ name: `@acme/${name}`, version: '1.0.0' }),
    );
    fs.writeFileSync(
      path.join(pkgDir, 'dist', 'walkerOS.json'),
      JSON.stringify({
        $meta: {
          package: `@acme/${name}`,
          type: 'destination',
          platform: ['server'],
        },
        schemas,
      }),
    );
  }

  beforeAll(() => {
    dir = fs.mkdtempSync(path.join(os.tmpdir(), 'walkeros-rule-settings-'));
    writePackage('queue', { settings: MAIN, mapping: MAPPING, setup: SETUP });
    writePackage('plain', { settings: MAIN });
  });

  afterAll(() => {
    fs.rmSync(dir, { recursive: true, force: true });
  });

  function flowWith(
    config: Record<string, unknown>,
    name = 'queue',
    variables?: Record<string, string>,
  ): Flow.Json {
    return {
      version: 4,
      ...(variables ? { variables } : {}),
      flows: {
        a: {
          config: {
            platform: 'server',
            bundle: {
              packages: { [`@acme/${name}`]: { path: `./${name}` } },
            },
          },
          destinations: {
            x: {
              package: `@acme/${name}`,
              config: { settings: { projectId: 'p' }, ...config },
            },
          },
        },
      },
    };
  }

  function findings(
    list: ValidateResult['errors'] | ValidateResult['warnings'],
  ) {
    return list.map(({ path: at, code, keyword }) => ({ at, code, keyword }));
  }

  function skipped(result: ValidateResult): unknown[] {
    const list = result.details.skipped;
    return Array.isArray(list) ? list : [];
  }

  const UNKNOWN = { code: 'ENTRY_SCHEMA', keyword: 'additionalProperties' };

  it.each<[string, Record<string, unknown>, string, unknown[], unknown[]]>([
    [
      'an unknown rule setting',
      { mapping: { order: { complete: { settings: { topik: 'x' } } } } },
      'queue',
      [{ at: `${AT}.mapping.order.complete.settings`, ...UNKNOWN }],
      [],
    ],
    [
      'a rule setting of the wrong type',
      { mapping: { order: { complete: { settings: { topic: 42 } } } } },
      'queue',
      [],
      [
        {
          at: `${AT}.mapping.order.complete.settings.topic`,
          code: 'ENTRY_SCHEMA',
          keyword: 'type',
        },
      ],
    ],
    [
      'an unknown setting in a rule array',
      { mapping: { order: { complete: [{ settings: { topik: 'x' } }] } } },
      'queue',
      [{ at: `${AT}.mapping.order.complete.0.settings`, ...UNKNOWN }],
      [],
    ],
    [
      'an unknown setup option',
      { setup: { partitionz: 1 } },
      'queue',
      [{ at: `${AT}.setup`, ...UNKNOWN }],
      [],
    ],
    ['setup: true', { setup: true }, 'queue', [], []],
    [
      'a package without a mapping schema',
      { mapping: { order: { complete: { settings: { topik: 'x' } } } } },
      'plain',
      [],
      [],
    ],
  ])('%s', async (_label, config, name, errors, warnings) => {
    const result = await validate('flow', flowWith(config, name), {
      configDir: dir,
    });
    expect(findings(result.errors)).toEqual(errors);
    expect(findings(result.warnings)).toEqual(warnings);
    expect(skipped(result)).toEqual([]);
  });

  it('defers a rule setting known only at runtime', async () => {
    const result = await validate(
      'flow',
      flowWith(
        {
          mapping: {
            order: { complete: { settings: { topic: '$var.topic' } } },
          },
        },
        'queue',
        { topic: '$env.TOPIC' },
      ),
      { configDir: dir },
    );
    expect(result.warnings).toEqual([]);
    expect(result.details.deferred).toEqual([
      {
        path: `${AT}.mapping.order.complete.settings.topic`,
        reference: '$env.TOPIC',
      },
    ]);
  });

  it('fails a rule setting of the wrong type under --strict', async () => {
    const result = await validate(
      'flow',
      flowWith({
        mapping: { order: { complete: { settings: { topic: 42 } } } },
      }),
      { configDir: dir, strict: true },
    );
    expect(result.valid).toBe(false);
    expect(result.errors).toEqual([]);
  });
});
