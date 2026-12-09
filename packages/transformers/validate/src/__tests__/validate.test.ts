import type { WalkerOS } from '@walkeros/core';
import { Validator } from '@cfworker/json-schema';
import { getValidator, validateEventAgainstContract } from '../validate';
import type { ContractSource } from '../types';

const pageViewSchema = {
  type: 'object',
  properties: {
    name: { type: 'string', const: 'page view' },
    data: {
      type: 'object',
      required: ['title', 'path'],
      properties: { title: { type: 'string' }, path: { type: 'string' } },
    },
  },
  required: ['name', 'data'],
};

const contractRule = (
  events: Record<string, Record<string, Record<string, unknown>>>,
): ContractSource => ({ events });

describe('validateEventAgainstContract', () => {
  it('valid event against a referenced schema returns isValid:true, no errors', () => {
    const event: WalkerOS.DeepPartialEvent = {
      name: 'page view',
      entity: 'page',
      action: 'view',
      data: { title: 'Home', path: '/' },
    };
    const result = validateEventAgainstContract(event, undefined, {
      contracts: [contractRule({ page: { view: pageViewSchema } })],
    });
    expect(result).toEqual({ isValid: true, errors: [] });
  });

  it('invalid event with two missing top-level required fields reports two errors', () => {
    // Flat top-level required so the error count is the two missing fields,
    // with no nested `properties` wrapper unit from @cfworker.
    const topLevelRequired = {
      type: 'object',
      required: ['name', 'data'],
      properties: { name: { type: 'string' } },
    };
    const event: WalkerOS.DeepPartialEvent = {
      entity: 'page',
      action: 'view',
    };
    const result = validateEventAgainstContract(event, undefined, {
      contracts: [contractRule({ page: { view: topLevelRequired } })],
    });
    expect(result.isValid).toBe(false);
    expect(result.errors.length).toBe(2);
    result.errors.forEach((issue) => {
      expect(typeof issue.path).toBe('string');
      expect(typeof issue.message).toBe('string');
      expect(issue.level).toBe('error');
    });
  });

  it('selects a wildcard *.* schema when no specific match exists', () => {
    const event: WalkerOS.DeepPartialEvent = {
      name: 'order complete',
      entity: 'order',
      action: 'complete',
    };
    const result = validateEventAgainstContract(event, undefined, {
      contracts: [
        contractRule({
          '*': { '*': { type: 'object', required: ['data'] } },
        }),
      ],
    });
    expect(result.isValid).toBe(false);
    expect(result.errors.length).toBe(1);
  });

  it('prefers entity.action over entity.*', () => {
    const event: WalkerOS.DeepPartialEvent = {
      name: 'page view',
      entity: 'page',
      action: 'view',
      data: { title: 'Home', path: '/' },
    };
    const result = validateEventAgainstContract(event, undefined, {
      contracts: [
        contractRule({
          page: {
            '*': { type: 'object', required: ['nonexistent'] },
            view: pageViewSchema,
          },
        }),
      ],
    });
    // entity.action (view) passes; entity.* (requires nonexistent) is NOT applied
    expect(result).toEqual({ isValid: true, errors: [] });
  });

  it('enforces a schema-only contract rule (no events block)', () => {
    const schemaOnlyRule = {
      description: 'whole-event shape',
      schema: {
        type: 'object',
        required: ['data'],
        properties: { data: { type: 'object', required: ['id'] } },
      },
    };

    const result = validateEventAgainstContract(
      { entity: 'order', action: 'complete' }, // no `data` → must fail
      undefined,
      { contracts: [schemaOnlyRule] },
    );

    expect(result.isValid).toBe(false);
  });

  it('applies an inline whole-event JSON Schema (no events key)', () => {
    const event: WalkerOS.DeepPartialEvent = {
      name: 'page view',
      entity: 'page',
      action: 'view',
    };
    const inline: ContractSource = {
      type: 'object',
      properties: { name: { const: 'order complete' } },
    };
    const result = validateEventAgainstContract(event, undefined, {
      contracts: [inline],
    });
    expect(result.isValid).toBe(false);
    expect(result.errors.length).toBeGreaterThanOrEqual(1);
  });

  it('format:true passes a well-formed event', () => {
    const event: WalkerOS.DeepPartialEvent = {
      name: 'page view',
      entity: 'page',
      action: 'view',
      data: { title: 'Home' },
    };
    const result = validateEventAgainstContract(event, undefined, {
      format: true,
    });
    expect(result).toEqual({ isValid: true, errors: [] });
  });

  it('format:true allows a missing entity (canonical partial: all fields optional)', () => {
    // format:true now validates the canonical partialEventJsonSchema, where
    // every field is optional. Missing fields pass; format checks STRUCTURE
    // and TYPES, not presence. This is the documented widening over the older
    // name/entity/action-required check.
    const event: WalkerOS.DeepPartialEvent = {
      name: 'page view',
      action: 'view',
    };
    const result = validateEventAgainstContract(event, undefined, {
      format: true,
    });
    expect(result).toEqual({ isValid: true, errors: [] });
  });

  it('format:true passes a full well-formed event', () => {
    const event: WalkerOS.DeepPartialEvent = {
      name: 'order complete',
      entity: 'order',
      action: 'complete',
      data: { id: 'O-1', value: 42.5 },
      context: { stage: ['checkout', 0] },
      timestamp: Date.now(),
    };
    const result = validateEventAgainstContract(event, undefined, {
      format: true,
    });
    expect(result).toEqual({ isValid: true, errors: [] });
  });

  it('format:true rejects an empty event id', () => {
    // The canonical structural schema (a documented superset of the old
    // name/entity/action-only check) requires id to be a non-empty string
    // (minLength:1). An empty id is a valid DeepPartialEvent at compile time
    // but fails the canonical schema.
    const event: WalkerOS.DeepPartialEvent = {
      name: 'page view',
      entity: 'page',
      action: 'view',
      id: '',
    };
    const result = validateEventAgainstContract(event, undefined, {
      format: true,
    });
    expect(result.isValid).toBe(false);
    expect(result.errors.length).toBeGreaterThanOrEqual(1);
  });

  it('format:true rejects a non-positive timestamp', () => {
    // timestamp must be an integer > 0 (exclusiveMinimum:0). A negative value
    // is a valid DeepPartialEvent (number) but fails the canonical schema,
    // proving format:true checks the full structure, not just name/entity/action.
    const event: WalkerOS.DeepPartialEvent = {
      name: 'page view',
      entity: 'page',
      action: 'view',
      timestamp: -1,
    };
    const result = validateEventAgainstContract(event, undefined, {
      format: true,
    });
    expect(result.isValid).toBe(false);
    expect(result.errors.length).toBeGreaterThanOrEqual(1);
  });

  it('ANDs across two contract sources and aggregates errors', () => {
    const topLevelRequired = {
      type: 'object',
      required: ['name', 'data'],
      properties: { name: { type: 'string' } },
    };
    const event: WalkerOS.DeepPartialEvent = {
      entity: 'page',
      action: 'view',
    };
    const inline: ContractSource = {
      type: 'object',
      properties: { entity: { const: 'order' } },
    };
    const result = validateEventAgainstContract(event, undefined, {
      contracts: [contractRule({ page: { view: topLevelRequired } }), inline],
    });
    expect(result.isValid).toBe(false);
    // Aggregated across both sources: 2 missing top-level required from the
    // rule + 2 from the inline const mismatch (@cfworker emits a parent
    // `properties` wrapper unit alongside the leaf `const` unit) = 4.
    expect(result.errors.length).toBe(4);
  });

  it('returns isValid:true when no contract entry matches (no constraint)', () => {
    const event: WalkerOS.DeepPartialEvent = {
      name: 'order complete',
      entity: 'order',
      action: 'complete',
    };
    const result = validateEventAgainstContract(event, undefined, {
      contracts: [contractRule({ page: { view: pageViewSchema } })],
    });
    expect(result).toEqual({ isValid: true, errors: [] });
  });

  it('reuses a cached Validator for an equal (re-cloned) schema', () => {
    // @cfworker's Validator export is a non-configurable getter, so a
    // constructor spy is impossible without casts. Assert the cache contract
    // directly: two structurally equal but distinct schema objects (as happens
    // when a flow re-clones its config) resolve to the same Validator instance.
    const schemaA = {
      type: 'object',
      required: ['name'],
      properties: { name: { type: 'string' } },
    };
    const schemaB = {
      type: 'object',
      required: ['name'],
      properties: { name: { type: 'string' } },
    };
    expect(schemaA).not.toBe(schemaB);
    expect(getValidator(schemaA)).toBe(getValidator(schemaB));
  });
});

describe('getValidator cache bounds', () => {
  const MiB = 1024 * 1024;
  const fill = (tag: string, count: number) => {
    for (let i = 0; i < count; i++) getValidator({ title: `${tag}-${i}` });
  };
  const sized = (title: string, chars: number) => ({
    title,
    description: 'x'.repeat(chars),
  });

  it('compiles a schema again after 1,000 newer distinct schemas', () => {
    const first = getValidator({ title: 'count-first' });
    fill('count', 1000);
    expect(getValidator({ title: 'count-first' })).not.toBe(first);
  });

  it('drops the oldest schema when the summed charge passes 8 MiB', () => {
    const first = getValidator(sized('size-first', 3 * MiB));
    getValidator(sized('size-second', 3 * MiB));
    expect(getValidator(sized('size-first', 3 * MiB))).not.toBe(first);
  });

  it('charges a nested schema per subschema, so small keys fill the budget', () => {
    // Eleven keys of about 6 KB each: far below 8 MiB of key text.
    const nested = (title: string) => {
      let schema: Record<string, unknown> = { title };
      for (let depth = 0; depth < 1000; depth++) schema = { a: schema };
      return schema;
    };
    const first = getValidator(nested('nested-first'));
    for (let i = 0; i < 10; i++) getValidator(nested(`nested-${i}`));
    expect(getValidator(nested('nested-first'))).not.toBe(first);
  });

  it('keeps a schema used between fills, as a hit makes it the newest', () => {
    const pinned = getValidator({ title: 'recent' });
    fill('before-hit', 999);
    getValidator({ title: 'recent' });
    fill('after-hit', 999);
    expect(getValidator({ title: 'recent' })).toBe(pinned);
  });

  it('compiles a schema past 8 MiB on every call and keeps the cached ones', () => {
    const neighbour = getValidator({ title: 'oversized-neighbour' });
    const oversized = sized('oversized', 8 * MiB);
    expect(getValidator(oversized)).not.toBe(getValidator(oversized));
    expect(getValidator({ title: 'oversized-neighbour' })).toBe(neighbour);
  });
});

describe('getValidator keeps the engine verdict', () => {
  const named: WalkerOS.DeepPartialEvent = {
    name: 'page view',
    entity: 'page',
    action: 'view',
    data: {},
  };
  const unnamed: WalkerOS.DeepPartialEvent = { entity: 'page', data: {} };
  const engineVerdict = (
    schema: Record<string, unknown>,
    event: WalkerOS.DeepPartialEvent,
  ) =>
    new Validator(JSON.parse(JSON.stringify(schema)), '2020-12').validate(event)
      .valid;

  // An embedded resource with an absolute $id and a relative $ref under a
  // root $id with an opaque scheme: the $ref resolves against its own base.
  const embedded = {
    $id: 'urn:example:root',
    $ref: 'https://example.com/a',
    $defs: {
      a: { $id: 'https://example.com/a', $ref: 'b' },
      b: { $id: 'https://example.com/b', type: 'object', required: ['name'] },
    },
  };

  it.each([
    ['a valid', named],
    ['an invalid', unnamed],
  ])('gives %s event the verdict of the engine alone', (_case, event) => {
    const result = validateEventAgainstContract(event, undefined, {
      contracts: [embedded],
    });
    expect(result.engineError).toBeUndefined();
    expect(result.isValid).toBe(engineVerdict(embedded, event));
  });

  it('keeps the verdict and does not cache a schema whose estimate fails', () => {
    // The engine takes a present __absolute_ref__ as already resolved, so it
    // never resolves "b" against the opaque base; the estimate does and fails.
    const preResolved = {
      $id: 'urn:example:pre',
      $ref: 'b',
      __absolute_ref__: 'urn:example:pre#/$defs/b',
      $defs: { b: { type: 'object', required: ['name'] } },
    };
    const result = validateEventAgainstContract(named, undefined, {
      contracts: [preResolved],
    });
    expect(result.isValid).toBe(engineVerdict(preResolved, named));
    expect(getValidator(preResolved)).not.toBe(getValidator(preResolved));
  });
});

describe('validateEventAgainstContract never throws', () => {
  const withUndefined: WalkerOS.DeepPartialEvent = {
    name: 'page view',
    entity: 'page',
    action: 'view',
    data: { path: '/x', referrer: undefined },
  };
  const brokenSchema = { $ref: '#/$defs/missing' };

  test('an undefined-valued member is absent, not a failure', () => {
    const result = validateEventAgainstContract(withUndefined, undefined, {
      format: true,
    });
    expect(result).toEqual({ isValid: true, errors: [] });
  });

  test('a contract naming the undefined member does not throw', () => {
    const contract = {
      type: 'object',
      properties: {
        data: {
          type: 'object',
          properties: { referrer: { type: 'string' } },
        },
      },
    };
    const result = validateEventAgainstContract(withUndefined, undefined, {
      contracts: [contract],
    });
    expect(result.isValid).toBe(true);
  });

  test('an engine failure becomes one issue plus engineError', () => {
    const result = validateEventAgainstContract(withUndefined, undefined, {
      contracts: [brokenSchema],
    });
    expect(result.isValid).toBe(false);
    expect(result.errors).toHaveLength(1);
    expect(result.engineError).toContain('Unresolved $ref');
  });

  test('the other schemas still report when one fails', () => {
    const result = validateEventAgainstContract(withUndefined, undefined, {
      contracts: [brokenSchema, { type: 'object', required: ['nope'] }],
    });
    expect(result.errors).toHaveLength(2);
  });
});
