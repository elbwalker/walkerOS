import fs from 'fs';
import os from 'os';
import path from 'path';
import { defaultContracts, isObject } from '@walkeros/core';
import {
  providerValue,
  RecipeMetaSchema,
  recipes,
  resolvePointer,
  type Recipe,
  type RecipeNeed,
} from '@walkeros/core/dev';
import { validateFlow } from '../../../commands/validate/validators/flow.js';
import { validateFlowConfig } from '../../../config/validators.js';
import { localPackageDir } from '../../helpers/local-packages.js';
import {
  collectExampleCases,
  isRecordMode,
} from '../../helpers/simulate-examples.js';

const recipesDir = path.join(localPackageDir('@walkeros/core'), 'recipes');
const cliPackage: unknown = JSON.parse(
  fs.readFileSync(path.resolve(__dirname, '../../../../package.json'), 'utf8'),
);

const flowFile = (id: string) => `recipes/${id}/flow.json`;
const metaFile = (id: string) => `recipes/${id}/recipe.json`;

/** A package's walkerOS.json as its build writes it, from the monorepo. */
function walkerOSJson(name: string): unknown {
  return JSON.parse(
    fs.readFileSync(
      path.join(localPackageDir(name), 'dist', 'walkerOS.json'),
      'utf8',
    ),
  );
}

const escape = (key: string) => key.replace(/~/g, '~0').replace(/\//g, '~1');
const segments = (pointer: string) =>
  pointer
    .slice(1)
    .split('/')
    .map((part) => part.replace(/~1/g, '/').replace(/~0/g, '~'));

/** Every leaf of a JSON value by pointer; an empty object or list is a leaf. */
function leaves(
  value: unknown,
  pointer = '',
  found = new Map<string, unknown>(),
): Map<string, unknown> {
  const entries = Array.isArray(value)
    ? value.map((item, index): [string, unknown] => [String(index), item])
    : isObject(value)
      ? Object.entries(value)
      : undefined;
  if (!entries?.length) found.set(pointer, value);
  for (const [key, item] of entries ?? [])
    leaves(item, `${pointer}/${escape(key)}`, found);
  return found;
}

/** The pointers of the leaves two values differ in, in the first one's order. */
function leafDifferences(a: unknown, b: unknown): string[] {
  const left = leaves(a);
  const right = leaves(b);
  return [...new Set([...left.keys(), ...right.keys()])].filter(
    (key) =>
      !left.has(key) ||
      !right.has(key) ||
      JSON.stringify(left.get(key)) !== JSON.stringify(right.get(key)),
  );
}

/** Sets (undefined deletes) the value at `keys`, creating missing objects. */
function setAt(doc: unknown, keys: string[], value: unknown): void {
  const [key, ...rest] = keys;
  if (!Array.isArray(doc) && !isObject(doc))
    throw new Error(`cannot set ${key} on a value that is no object or list`);
  if (!rest.length) {
    if (value === undefined) Reflect.deleteProperty(doc, key);
    else Reflect.set(doc, key, value);
    return;
  }
  const child: unknown = Reflect.get(doc, key);
  if (!Array.isArray(child) && !isObject(child)) Reflect.set(doc, key, {});
  setAt(Reflect.get(doc, key), rest, value);
}

/** Deletes the value at `keys` and every object the deletion leaves empty. */
function removeAt(doc: unknown, keys: string[]): void {
  const [key, ...rest] = keys;
  if (!isObject(doc) || !Object.hasOwn(doc, key)) return;
  if (rest.length) removeAt(doc[key], rest);
  const child = doc[key];
  if (!rest.length || (isObject(child) && !Object.keys(child).length))
    delete doc[key];
}

/** The value at a need's pointer without its examples and this recipe's own parts. */
function needValue(recipe: Recipe, need: RecipeNeed): unknown {
  const value = structuredClone(resolvePointer(recipe.flow, need.pointer));
  if (isObject(value)) delete value.examples;
  for (const part of recipe.meta.parts)
    if (part.pointer.startsWith(`${need.pointer}/`))
      removeAt(value, segments(part.pointer.slice(need.pointer.length)));
  return value;
}

function providerName(need: RecipeNeed): string {
  return 'recipe' in need.from
    ? `${flowFile(need.from.recipe)} ${need.pointer}`
    : `the step composeQuickstart builds from ${need.from.package}${need.from.export ? ` (${need.from.export})` : ''} examples.minimal`;
}

function needProblems(recipe: Recipe, all: Recipe[]): string[] {
  return recipe.meta.needs.flatMap((need) => {
    let provided: unknown;
    try {
      provided = providerValue(all, need, walkerOSJson);
    } catch (error) {
      return [
        `${metaFile(recipe.id)}: ${error instanceof Error ? error.message : String(error)}`,
      ];
    }
    const [first] = leafDifferences(needValue(recipe, need), provided);
    if (first === undefined) return [];
    return [
      [
        `${flowFile(recipe.id)} ${need.pointer} (need "${need.id}")`,
        `  differs from ${providerName(need)}`,
        `  first difference at ${first || 'the value itself'}`,
        `  RECORD=1 npx jest src/__tests__/unit/examples/recipes.test.ts writes the provider's value`,
      ].join('\n'),
    ];
  });
}

/** Recipes ordered so every recipe comes after the recipes it needs. */
function providersFirst(all: Recipe[]): Recipe[] {
  const byId = new Map(all.map((recipe) => [recipe.id, recipe]));
  const order: Recipe[] = [];
  const visit = (recipe: Recipe, trail: string[]): void => {
    if (order.includes(recipe)) return;
    if (trail.includes(recipe.id))
      throw new Error(
        `recipes need each other in a cycle: ${[...trail.slice(trail.indexOf(recipe.id)), recipe.id].join(' -> ')}`,
      );
    for (const need of recipe.meta.needs) {
      const provider =
        'recipe' in need.from ? byId.get(need.from.recipe) : undefined;
      if (provider) visit(provider, [...trail, recipe.id]);
    }
    order.push(recipe);
  };
  for (const recipe of all) visit(recipe, []);
  return order;
}

/**
 * Writes each need's provider value into its dependent's flow.json under
 * `dir`, providers first, keeping the dependent's examples and own parts.
 * Returns the recipes as written.
 */
function recordNeeds(all: Recipe[], dir: string): Recipe[] {
  let current = all;
  for (const recipe of providersFirst(all)) {
    const flow = structuredClone(recipe.flow);
    let changed = false;
    for (const need of recipe.meta.needs) {
      const provided = providerValue(current, need, walkerOSJson);
      if (!leafDifferences(needValue(recipe, need), provided).length) continue;
      const old = resolvePointer(flow, need.pointer);
      const value = structuredClone(provided);
      if (isObject(old) && isObject(value)) {
        for (const part of recipe.meta.parts)
          if (part.pointer.startsWith(`${need.pointer}/`)) {
            const rest = part.pointer.slice(need.pointer.length);
            setAt(value, segments(rest), resolvePointer(old, rest));
          }
        if (old.examples !== undefined) value.examples = old.examples;
      }
      setAt(flow, segments(need.pointer), value);
      changed = true;
    }
    if (!changed) continue;
    fs.writeFileSync(
      path.join(dir, recipe.id, 'flow.json'),
      `${JSON.stringify(flow, null, 2)}\n`,
    );
    const written = { ...recipe, flow: validateFlowConfig(flow) };
    current = current.map((r) => (r.id === recipe.id ? written : r));
  }
  return current;
}

const CHAIN_SLOT = /\/(next|before)$/;

function partProblems(recipe: Recipe): string[] {
  const seen = new Set<string>();
  return recipe.meta.parts.flatMap(({ id, pointer, chain }) => {
    const at = `${metaFile(recipe.id)} part "${id}"`;
    const problems: string[] = [];
    if (seen.has(id)) problems.push(`${at}: the id is used twice`);
    seen.add(id);
    if (resolvePointer(recipe.flow, pointer) === undefined)
      problems.push(
        `${at}: ${pointer} resolves to nothing in ${flowFile(recipe.id)}`,
      );
    if (CHAIN_SLOT.test(pointer) && !chain)
      problems.push(
        `${at}: ${pointer} is a chain slot, so it names its chain placement (first or last)`,
      );
    if (!CHAIN_SLOT.test(pointer) && chain)
      problems.push(
        `${at}: chain is only for a pointer ending in /next or /before`,
      );
    return problems;
  });
}

const STEP_KINDS = [
  'sources',
  'transformers',
  'destinations',
  'stores',
] as const;

function stepPackages(recipe: Recipe): Array<[string, string]> {
  return Object.entries(recipe.flow.flows).flatMap(([flowName, flow]) =>
    STEP_KINDS.flatMap((kind) =>
      Object.entries(flow[kind] ?? {}).flatMap(
        ([name, step]): Array<[string, string]> =>
          step.package
            ? [[`/flows/${flowName}/${kind}/${name}/package`, step.package]]
            : [],
      ),
    ),
  );
}

function bundleProblems(recipe: Recipe): string[] {
  return Object.entries(recipe.flow.flows)
    .filter(([, flow]) => flow.config?.bundle?.packages !== undefined)
    .map(
      ([flowName]) =>
        `${flowFile(recipe.id)} /flows/${flowName}/config/bundle/packages: a recipe names its packages on its steps only`,
    );
}

function packageProblems(recipe: Recipe): string[] {
  const declared = (field: string) => {
    const deps = isObject(cliPackage) ? cliPackage[field] : undefined;
    return isObject(deps) ? Object.keys(deps) : [];
  };
  const cliDeps = new Set([
    ...declared('dependencies'),
    ...declared('devDependencies'),
  ]);
  return stepPackages(recipe)
    .filter(([, name]) => name.startsWith('@walkeros/') && !cliDeps.has(name))
    .map(
      ([pointer, name]) =>
        `${flowFile(recipe.id)} ${pointer}: ${name} is no dependency of @walkeros/cli, so a change to it would not rerun the recipe's checks`,
    );
}

/** Every example of every flow with its pointer. */
function examplesOf(recipe: Recipe) {
  return Object.keys(recipe.flow.flows).flatMap((flowName) =>
    collectExampleCases(recipe.flow, flowName).map((c) => ({
      ...c,
      flowName,
      pointer: `/flows/${flowName}/${c.stepKind}s/${c.stepName}/examples/${c.exampleName}`,
    })),
  );
}

const EVENT_KEYS = [
  'name',
  'entity',
  'action',
  'id',
  'timestamp',
  'consent',
  'user',
];

function eventProblems(recipe: Recipe): string[] {
  const all = examplesOf(recipe);
  return all.flatMap(({ example, pointer, exampleName, flowName }) => {
    const at = `${flowFile(recipe.id)} ${pointer}/in`;
    const event = example.in;
    if (!isObject(event)) return [`${at}: no event`];
    const missing = EVENT_KEYS.filter((key) => event[key] === undefined);
    const problems = missing.length
      ? [`${at} lacks ${missing.join(', ')}`]
      : [];
    const first = all.find(
      (other) =>
        other.flowName === flowName && other.exampleName === exampleName,
    );
    const differs = first && leafDifferences(first.example.in, event)[0];
    if (first && differs !== undefined)
      problems.push(
        `${at} differs from ${first.pointer}/in at ${differs}: examples with one name are one event at several steps`,
      );
    return problems;
  });
}

function wordProblems(recipe: Recipe): string[] {
  return examplesOf(recipe).flatMap(({ example, pointer }) =>
    (['title', 'description'] as const)
      .filter((key) => !example[key]?.trim())
      .map((key) => `${flowFile(recipe.id)} ${pointer} has no ${key}`),
  );
}

function contrastProblems(recipe: Recipe): string[] {
  const all = examplesOf(recipe).filter((c) => c.stepKind === 'destination');
  return all
    .filter(({ example }) => example.out?.length === 0)
    .filter(
      ({ example, stepName, flowName }) =>
        !all.some(
          (sibling) =>
            sibling.flowName === flowName &&
            sibling.stepName === stepName &&
            (sibling.example.out?.length ?? 0) > 0 &&
            leafDifferences(example.in, sibling.example.in).filter(
              (leaf) => leaf !== '/id',
            ).length === 1,
        ),
    )
    .map(
      ({ pointer }) =>
        `${flowFile(recipe.id)} ${pointer}: an empty out needs a sibling with a non-empty out whose in differs in exactly one leaf besides id`,
    );
}

function transformerProblems(recipe: Recipe): string[] {
  return examplesOf(recipe)
    .filter((c) => c.stepKind === 'transformer')
    .flatMap(({ example, pointer }) =>
      (example.out ?? []).flatMap((effect, index) => {
        const result = effect[0] === 'return' ? effect[1] : undefined;
        if (!isObject(result) || !isObject(result.event)) return [];
        const changed = leafDifferences(example.in, result.event);
        return changed.length > 3
          ? [
              `${flowFile(recipe.id)} ${pointer}/out/${index}: the returned event differs from in in ${changed.length} leaves (${changed.join(', ')}), at most 3: the in lacks fields the collector fills`,
            ]
          : [];
      }),
    );
}

/** The default contract and its rule for an event, from @walkeros/core. */
function defaultRule(
  entity: string,
  action: string,
): [string, unknown] | undefined {
  for (const [name, contract] of Object.entries(defaultContracts)) {
    const rule = contract.events?.[entity]?.[action];
    if (rule) return [name, rule];
  }
  return undefined;
}

/** Schema keywords that describe the value and constrain nothing. */
const ANNOTATIONS = ['title', 'description', 'examples'];

/** Values of a recipe's list that the default's list at the same place lacks. */
function outside(
  value: unknown,
  allowed: unknown,
  at: string,
  what: string,
): string[] {
  if (!Array.isArray(value))
    return [`${at}: the check does not follow a value that is no list`];
  const known = Array.isArray(allowed) ? allowed : [];
  const extra = value.filter((item) => !known.includes(item));
  return extra.length ? [`${at}: ${extra.map(String).join(', ')} ${what}`] : [];
}

/** Every keyword of a recipe's schema compared with the default's, or refused. */
function schemaProblems(
  own: unknown,
  standard: unknown,
  pointer: string,
  where: string,
): string[] {
  if (!isObject(own))
    return [`${pointer}: the check does not follow a schema that is no object`];
  const theirs = isObject(standard) ? standard : {};
  return Object.entries(own).flatMap(([key, value]): string[] => {
    const at = `${pointer}/${escape(key)}`;
    switch (key) {
      case 'type':
        return JSON.stringify(value) === JSON.stringify(theirs.type)
          ? []
          : [
              `${at}: ${JSON.stringify(value)} where ${where} has ${JSON.stringify(theirs.type)}`,
            ];
      case 'required':
        return outside(
          value,
          theirs.required,
          at,
          `is not required in ${where}`,
        );
      case 'enum':
        return outside(
          value,
          theirs.enum,
          at,
          `is not in the enum of ${where}`,
        );
      case 'properties': {
        if (!isObject(value))
          return [
            `${at}: the check does not follow properties that are no object`,
          ];
        const properties = isObject(theirs.properties) ? theirs.properties : {};
        return Object.entries(value).flatMap(([name, schema]) =>
          Object.hasOwn(properties, name)
            ? schemaProblems(
                schema,
                properties[name],
                `${at}/${escape(name)}`,
                where,
              )
            : [`${at}/${escape(name)}: no such key in ${where}`],
        );
      }
      case 'contains':
      case 'items':
        return theirs[key] === undefined
          ? [`${at}: ${where} has none`]
          : schemaProblems(value, theirs[key], at, where);
      default:
        return ANNOTATIONS.includes(key)
          ? []
          : [`${at}: the check does not follow ${key}`];
    }
  });
}

function contractProblems(recipe: Recipe): string[] {
  return Object.entries(recipe.flow.contract ?? {}).flatMap(
    ([contractName, contract]) => [
      ...(contract.schema === undefined
        ? []
        : [
            `${flowFile(recipe.id)} /contract/${escape(contractName)}/schema: the check compares event rules only, not a contract-wide schema`,
          ]),
      ...Object.entries(contract.events ?? {}).flatMap(([entity, actions]) =>
        Object.entries(actions).flatMap(([action, rule]) => {
          const pointer = `${flowFile(recipe.id)} /contract/${escape(contractName)}/events/${escape(entity)}/${escape(action)}`;
          const standard = defaultRule(entity, action);
          if (!standard)
            return [
              `${pointer}: ${entity} ${action} is no event of the default contracts`,
            ];
          return schemaProblems(
            rule,
            standard[1],
            pointer,
            `the default contract ${standard[0]}`,
          );
        }),
      ),
    ],
  );
}

/** The schema an event path reads, or undefined when the schema does not define it. */
function schemaAt(schema: unknown, eventPath: string): unknown {
  let current = schema;
  for (const key of eventPath.split('.')) {
    if (!isObject(current)) return undefined;
    const properties = current.properties;
    if (isObject(properties) && Object.hasOwn(properties, key))
      current = properties[key];
    else if (/^(\d+|\*)$/.test(key))
      current = current.contains ?? current.items;
    else return undefined;
  }
  return current;
}

/** Every event path a mapping value reads that `schema` does not define. */
function readProblems(
  value: unknown,
  schema: unknown,
  pointer: string,
  label: string,
): string[] {
  if (typeof value === 'string')
    return value.startsWith('$')
      ? [`${pointer}: the check does not follow ${value.split(/[.:]/)[0]}`]
      : schemaAt(schema, value) === undefined
        ? [`${pointer} reads ${value}, which ${label} does not define`]
        : [];
  if (Array.isArray(value))
    return value.flatMap((item, index) =>
      readProblems(item, schema, `${pointer}/${index}`, label),
    );
  if (!isObject(value))
    return [`${pointer}: the check does not follow this value`];
  return Object.entries(value).flatMap(([key, item]) => {
    const at = `${pointer}/${escape(key)}`;
    if (key === 'value' || key === 'condition') return [];
    if (key === 'key') return readProblems(item, schema, at, label);
    if (key === 'map' && isObject(item))
      return Object.entries(item).flatMap(([name, entry]) =>
        readProblems(entry, schema, `${at}/${escape(name)}`, label),
      );
    if (key === 'loop' && Array.isArray(item) && typeof item[0] === 'string') {
      const list = schemaAt(schema, item[0]);
      const itemSchema = isObject(list)
        ? (list.contains ?? list.items)
        : undefined;
      if (itemSchema === undefined)
        return [
          `${at}/0 loops over ${item[0]}, which ${label} does not define as a list`,
        ];
      return readProblems(item[1], itemSchema, `${at}/1`, label);
    }
    return [`${at}: the check does not follow ${key}`];
  });
}

function ruleProblems(
  rule: unknown,
  schema: unknown,
  pointer: string,
  label: string,
): string[] {
  if (Array.isArray(rule))
    return rule.flatMap((item, index) =>
      ruleProblems(item, schema, `${pointer}/${index}`, label),
    );
  if (!isObject(rule)) return [`${pointer}: no mapping rule`];
  return Object.entries(rule).flatMap(([key, item]) =>
    key === 'data'
      ? readProblems(item, schema, `${pointer}/data`, label)
      : ['name', 'condition', 'ignore'].includes(key)
        ? []
        : [`${pointer}/${escape(key)}: the check does not follow ${key}`],
  );
}

function mappingProblems(recipe: Recipe): string[] {
  const contracts = Object.entries(recipe.flow.contract ?? {});
  return Object.entries(recipe.flow.flows).flatMap(([flowName, flow]) =>
    Object.entries(flow.destinations ?? {}).flatMap(([stepName, step]) => {
      const mapping = isObject(step.config) ? step.config.mapping : undefined;
      if (!isObject(mapping)) return [];
      return contracts.flatMap(([contractName, contract]) =>
        Object.entries(contract.events ?? {}).flatMap(([entity, actions]) =>
          Object.entries(actions).flatMap(([action, schema]) =>
            // The exact rule and every wildcard rule that also applies to it.
            [...new Set([entity, '*'])].flatMap((entityKey) =>
              [...new Set([action, '*'])].flatMap((actionKey) => {
                const actionRules = mapping[entityKey];
                const rule = isObject(actionRules)
                  ? actionRules[actionKey]
                  : undefined;
                if (rule === undefined) return [];
                return ruleProblems(
                  rule,
                  schema,
                  `${flowFile(recipe.id)} /flows/${flowName}/destinations/${stepName}/config/mapping/${escape(entityKey)}/${escape(actionKey)}`,
                  `contract ${contractName} for ${entity} ${action}`,
                );
              }),
            ),
          ),
        ),
      );
    }),
  );
}

function dashProblems(recipe: Recipe): string[] {
  const dashes = /[\u2013\u2014]/;
  return [
    [metaFile(recipe.id), recipe.meta],
    [flowFile(recipe.id), recipe.flow],
  ]
    .filter(([, value]) => dashes.test(JSON.stringify(value)))
    .map(([file]) => `${file} holds an em or en dash`);
}

type Check = (recipe: Recipe, all: Recipe[]) => string[];

const checks = {
  'parts resolve, unique ids, chain exactly on chain slots': partProblems,
  'no config.bundle.packages': bundleProblems,
  'every @walkeros package a cli dependency': packageProblems,
  'complete example events, one event per name': eventProblems,
  'every example has a title and a description': wordProblems,
  'every empty destination out has its contrast pair': contrastProblems,
  'transformer outs change at most three leaves': transformerProblems,
  'contract keys and types match the default contracts': contractProblems,
  'mappings read only what the contract defines': mappingProblems,
  'every need equals its provider': needProblems,
  'no em or en dash': dashProblems,
} satisfies Record<string, Check>;

type Rule = keyof typeof checks;
const rules = Object.keys(checks).filter((key): key is Rule => key in checks);

describe('shipped recipes', () => {
  const folders = fs
    .readdirSync(recipesDir, { withFileTypes: true })
    .filter((entry) => entry.isDirectory())
    .map((entry) => entry.name);
  const read = (folder: string, file: string): unknown =>
    JSON.parse(fs.readFileSync(path.join(recipesDir, folder, file), 'utf8'));

  // RECORD=1 writes the provider values first, so every test here reads
  // the files as written.
  let checked = recipes;
  beforeAll(() => {
    if (isRecordMode()) checked = recordNeeds(recipes, recipesDir);
  });
  const recipeOf = (id: string): Recipe => {
    const recipe = checked.find((r) => r.id === id);
    if (!recipe) throw new Error(`no recipe ${id}`);
    return recipe;
  };

  it('exports every folder and nothing else', () => {
    expect(recipes.map((recipe) => recipe.id).sort()).toEqual(folders.sort());
  });

  it.each(folders)(
    '%s: recipe.json matches the schema, its id is the folder, and the export holds the files',
    (folder) => {
      const meta = RecipeMetaSchema.parse(read(folder, 'recipe.json'));
      expect(meta.id).toBe(folder);
      const recipe = recipeOf(folder);
      expect(recipe.meta).toEqual(meta);
      expect(recipe.flow).toEqual(read(folder, 'flow.json'));
    },
  );

  it.each(recipes.map((recipe) => recipe.id))(
    '%s: validates strict with 0 errors and 0 warnings',
    (id) => {
      const result = validateFlow(recipeOf(id).flow, { strict: true });
      expect([...result.errors, ...result.warnings]).toEqual([]);
      expect(result.valid).toBe(true);
    },
  );

  it('orders providers before the recipes that need them, with no cycle', () => {
    expect(() => providersFirst(recipes)).not.toThrow();
  });

  it.each(
    rules.flatMap((rule) =>
      recipes.map((recipe) => [recipe.id, rule] as const),
    ),
  )('%s: %s', (id, rule) => {
    expect(checks[rule](recipeOf(id), checked)).toEqual([]);
  });
});

describe('recipe checks', () => {
  const contractRecipe = recipes.find(
    (r) => r.id === 'write-your-tracking-plan-as-a-contract',
  );
  if (!contractRecipe) throw new Error('no contract recipe');
  const plan = resolvePointer(contractRecipe.flow, '/contract/default');

  const fixture = (meta: unknown, flow: unknown): Recipe => {
    const parsed = RecipeMetaSchema.parse(meta);
    return { id: parsed.id, meta: parsed, flow: validateFlowConfig(flow) };
  };

  /** A copy of a recipe with values set (undefined deletes) at flow and recipe.json pointers. */
  const variant = (
    base: Recipe,
    flowEdits: Record<string, unknown>,
    metaEdits: Record<string, unknown> = {},
  ): Recipe => {
    // A JSON copy: fixtures share event objects between steps, which
    // structuredClone would keep shared.
    const flow: unknown = JSON.parse(JSON.stringify(base.flow));
    const meta: unknown = JSON.parse(JSON.stringify(base.meta));
    for (const [pointer, value] of Object.entries(flowEdits))
      setAt(flow, segments(pointer), value);
    for (const [pointer, value] of Object.entries(metaEdits))
      setAt(meta, segments(pointer), value);
    return fixture(meta, flow);
  };

  const words = { question: 'Q?', summary: 'S.', when: [], skip: [] };
  const event = (id: string, data: Record<string, unknown>) => ({
    name: 'order complete',
    entity: 'order',
    action: 'complete',
    id,
    timestamp: 1700000000000,
    trigger: 'load',
    data,
    nested: [
      {
        entity: 'product',
        data: { id: 'SKU-1', name: 'Trail Runner', price: 129.9, quantity: 1 },
      },
    ],
    user: { device: 'd3v1c3', session: 's3ss10n' },
    consent: { analytics: true },
  });
  const complete = event('ev-complete', {
    id: 'ORD-100',
    value: 129.9,
    currency: 'EUR',
  });
  const broken = event('ev-broken', { id: 'ORD-100', value: 129.9 });
  const sent = [['sendServer', 'https://vendor.test', '{}']];

  const ga4Config = {
    consent: { analytics: true },
    settings: {
      measurementId: 'G-TEST123',
      apiSecret: '$secret.GA4_API_SECRET',
    },
    mapping: {
      order: {
        complete: {
          name: 'purchase',
          data: {
            map: {
              params: {
                map: {
                  transaction_id: 'data.id',
                  value: 'data.value',
                  currency: 'data.currency',
                  items: {
                    loop: [
                      'nested',
                      {
                        condition:
                          "$code:(entity) => entity && entity.entity === 'product'",
                        map: {
                          item_id: 'data.id',
                          item_name: 'data.name',
                          price: 'data.price',
                          quantity: { key: 'data.quantity', value: 1 },
                        },
                      },
                    ],
                  },
                },
              },
            },
          },
        },
      },
    },
  };

  const mapping = fixture(
    {
      id: 'mapping',
      ...words,
      needs: [
        {
          id: 'plan',
          what: 'The plan.',
          pointer: '/contract/default',
          from: { recipe: 'write-your-tracking-plan-as-a-contract' },
        },
        {
          id: 'ga4',
          what: 'A GA4 destination.',
          pointer: '/flows/server/destinations/ga4',
          from: { package: '@walkeros/server-destination-ga4' },
        },
      ],
      parts: [
        {
          id: 'purchase-rule',
          pointer:
            '/flows/server/destinations/ga4/config/mapping/order/complete',
          note: 'The rule.',
          docs: [{ page: 'mapping' }],
        },
      ],
    },
    {
      version: 4,
      contract: { default: plan },
      flows: {
        server: {
          config: { platform: 'server' },
          destinations: {
            ga4: {
              package: '@walkeros/server-destination-ga4',
              config: ga4Config,
              examples: {
                orderComplete: {
                  title: 'An order',
                  description: 'Sent.',
                  in: complete,
                  out: sent,
                },
              },
            },
          },
        },
      },
    },
  );

  const verdict = (from: unknown, valid: boolean) => [
    [
      'return',
      { event: { ...(isObject(from) ? from : {}), source: { valid } } },
    ],
  ];

  const guard = fixture(
    {
      id: 'guard',
      ...words,
      needs: [
        {
          id: 'plan',
          what: 'The plan.',
          pointer: '/contract/default',
          from: { recipe: 'write-your-tracking-plan-as-a-contract' },
        },
        {
          id: 'vendor',
          what: 'A vendor.',
          pointer: '/flows/server/destinations/ga4',
          from: { recipe: 'mapping' },
        },
        {
          id: 'warehouse',
          what: 'A warehouse.',
          pointer: '/flows/server/destinations/warehouse',
          from: {
            package: '@walkeros/server-destination-gcp',
            export: 'destinationBigQuery',
          },
        },
      ],
      parts: [
        {
          id: 'validate-step',
          pointer: '/flows/server/transformers/validate',
          note: 'Checks.',
          docs: [{ page: 'transformers/validate' }],
        },
        {
          id: 'every-event',
          pointer: '/flows/server/collector/next',
          chain: 'last',
          note: 'Every event.',
          docs: [{ page: 'getting-started/flow/routing' }],
        },
        {
          id: 'vendor-stop',
          pointer: '/flows/server/destinations/ga4/before',
          chain: 'first',
          note: 'Stops.',
          docs: [
            {
              page: 'getting-started/flow/routing',
              anchor: 'dropping-an-event-with-stop',
            },
          ],
        },
      ],
    },
    {
      version: 4,
      contract: { default: plan },
      flows: {
        server: {
          config: { platform: 'server' },
          collector: { next: 'validate' },
          transformers: {
            validate: {
              package: '@walkeros/transformer-validate',
              config: {
                settings: { contract: ['$contract.default'], mode: 'pass' },
              },
              examples: {
                orderWithoutCurrency: {
                  title: 'An order without a currency',
                  description: 'Kept with its verdict.',
                  in: broken,
                  out: verdict(broken, false),
                },
                orderComplete: {
                  title: 'An order',
                  description: 'Kept.',
                  in: complete,
                  out: verdict(complete, true),
                },
              },
            },
          },
          destinations: {
            ga4: {
              package: '@walkeros/server-destination-ga4',
              before: {
                match: {
                  key: 'event.source.valid',
                  operator: 'eq',
                  value: 'false',
                },
                stop: true,
              },
              config: ga4Config,
              examples: {
                orderWithoutCurrency: {
                  title: 'An order without a currency',
                  description: 'Not sent.',
                  in: broken,
                  out: [],
                },
                orderComplete: {
                  title: 'An order',
                  description: 'Sent.',
                  in: complete,
                  out: sent,
                },
              },
            },
            warehouse: {
              package: '@walkeros/server-destination-gcp',
              import: 'destinationBigQuery',
              config: { settings: { projectId: 'YOUR_PROJECT_ID' } },
            },
          },
        },
      },
    },
  );

  const fixtures = [contractRecipe, mapping, guard];
  const run = (rule: Rule, recipe: Recipe) =>
    checks[rule](recipe, [...fixtures, recipe]);

  it.each(
    rules.flatMap((rule) =>
      [mapping, guard].map((recipe) => [recipe.id, rule] as const),
    ),
  )('fixture %s passes: %s', (id, rule) => {
    const recipe = id === 'mapping' ? mapping : guard;
    expect(run(rule, recipe)).toEqual([]);
  });

  const ga4Examples = '/flows/server/destinations/ga4/examples';
  const validateExamples = '/flows/server/transformers/validate/examples';
  const rule = '/contract/default/events/order/complete';
  const items =
    '/flows/server/destinations/ga4/config/mapping/order/complete/data/map/params/map/items/loop/1/map';

  it.each([
    [
      'parts resolve, unique ids, chain exactly on chain slots',
      variant(
        guard,
        {},
        {
          '/parts': [
            {
              id: 'gone',
              pointer: '/flows/server/transformers/nothing',
              note: 'N.',
              docs: [{ page: 'p' }],
            },
            {
              id: 'gone',
              pointer: '/flows/server/collector/next',
              note: 'N.',
              docs: [{ page: 'p' }],
            },
            {
              id: 'step',
              pointer: '/flows/server/transformers/validate',
              chain: 'last',
              note: 'N.',
              docs: [{ page: 'p' }],
            },
          ],
        },
      ),
      [
        'recipes/guard/recipe.json part "gone": /flows/server/transformers/nothing resolves to nothing in recipes/guard/flow.json',
        'recipes/guard/recipe.json part "gone": the id is used twice',
        'recipes/guard/recipe.json part "gone": /flows/server/collector/next is a chain slot, so it names its chain placement (first or last)',
        'recipes/guard/recipe.json part "step": chain is only for a pointer ending in /next or /before',
      ],
    ],
    [
      'no config.bundle.packages',
      variant(mapping, {
        '/flows/server/config/bundle': {
          packages: { '@walkeros/server-destination-ga4': {} },
        },
      }),
      [
        'recipes/mapping/flow.json /flows/server/config/bundle/packages: a recipe names its packages on its steps only',
      ],
    ],
    [
      'every @walkeros package a cli dependency',
      variant(mapping, {
        '/flows/server/destinations/ga4/package':
          '@walkeros/server-destination-mixpanel',
      }),
      [
        "recipes/mapping/flow.json /flows/server/destinations/ga4/package: @walkeros/server-destination-mixpanel is no dependency of @walkeros/cli, so a change to it would not rerun the recipe's checks",
      ],
    ],
    [
      'complete example events, one event per name',
      variant(guard, {
        [`${validateExamples}/orderComplete/in/user`]: undefined,
      }),
      [
        `recipes/guard/flow.json ${validateExamples}/orderComplete/in lacks user`,
        `recipes/guard/flow.json ${ga4Examples}/orderComplete/in differs from ${validateExamples}/orderComplete/in at /user/device: examples with one name are one event at several steps`,
      ],
    ],
    [
      'every example has a title and a description',
      variant(mapping, { [`${ga4Examples}/orderComplete/title`]: undefined }),
      [`recipes/mapping/flow.json ${ga4Examples}/orderComplete has no title`],
    ],
    [
      'every empty destination out has its contrast pair',
      variant(guard, {
        [`${ga4Examples}/orderComplete/in/data/value`]: 1,
      }),
      [
        `recipes/guard/flow.json ${ga4Examples}/orderWithoutCurrency: an empty out needs a sibling with a non-empty out whose in differs in exactly one leaf besides id`,
      ],
    ],
    [
      'transformer outs change at most three leaves',
      variant(guard, {
        [`${validateExamples}/orderComplete/out`]: verdict(
          { ...complete, timing: 1, group: 'g', count: 2 },
          true,
        ),
      }),
      [
        `recipes/guard/flow.json ${validateExamples}/orderComplete/out/0: the returned event differs from in in 4 leaves (/timing, /group, /count, /source/valid), at most 3: the in lacks fields the collector fills`,
      ],
    ],
    [
      'contract keys and types match the default contracts',
      variant(contractRecipe, {
        [`${rule}/properties/data/properties/vat`]: { type: 'number' },
        [`${rule}/properties/data/properties/currency/type`]: 'number',
        [`${rule}/properties/data/required`]: [
          'id',
          'value',
          'currency',
          'tax',
        ],
        '/contract/default/events/order/teleport': {},
        '/contract/default/schema': { type: 'object' },
      }),
      [
        'recipes/write-your-tracking-plan-as-a-contract/flow.json /contract/default/schema: the check compares event rules only, not a contract-wide schema',
        `recipes/write-your-tracking-plan-as-a-contract/flow.json ${rule}/properties/data/required: tax is not required in the default contract ecommerce`,
        `recipes/write-your-tracking-plan-as-a-contract/flow.json ${rule}/properties/data/properties/currency/type: "number" where the default contract ecommerce has "string"`,
        `recipes/write-your-tracking-plan-as-a-contract/flow.json ${rule}/properties/data/properties/vat: no such key in the default contract ecommerce`,
        'recipes/write-your-tracking-plan-as-a-contract/flow.json /contract/default/events/order/teleport: order teleport is no event of the default contracts',
      ],
    ],
    [
      'mappings read only what the contract defines',
      variant(mapping, {
        [`${items}/item_name`]: 'data.title',
        [`${items}/price`]: { fn: '$code:(e) => e.data.price' },
        [`${items}/quantity`]: { key: 'data.quantity', set: [] },
      }),
      [
        `recipes/mapping/flow.json ${items}/item_name reads data.title, which contract default for order complete does not define`,
        `recipes/mapping/flow.json ${items}/price/fn: the check does not follow fn`,
        `recipes/mapping/flow.json ${items}/quantity/set: the check does not follow set`,
      ],
    ],
    [
      'every need equals its provider',
      variant(mapping, {
        '/flows/server/destinations/ga4/config/settings/measurementId':
          'G-OTHER',
      }),
      [
        [
          'recipes/mapping/flow.json /flows/server/destinations/ga4 (need "ga4")',
          '  differs from the step composeQuickstart builds from @walkeros/server-destination-ga4 examples.minimal',
          '  first difference at /config/settings/measurementId',
          "  RECORD=1 npx jest src/__tests__/unit/examples/recipes.test.ts writes the provider's value",
        ].join('\n'),
      ],
    ],
    [
      'every need equals its provider',
      variant(guard, {}, { '/needs/1/from': { recipe: 'nothing' } }),
      [
        'recipes/guard/recipe.json: need "vendor" names the recipe nothing, which does not exist',
      ],
    ],
    [
      'no em or en dash',
      variant(mapping, {
        [`${ga4Examples}/orderComplete/description`]: 'Sent \u2014 fast.',
      }),
      ['recipes/mapping/flow.json holds an em or en dash'],
    ],
    [
      'mappings read only what the contract defines',
      variant(mapping, {
        '/flows/server/destinations/ga4/config/mapping/*/complete': {
          name: 'purchase',
          data: 'data.coupon',
        },
      }),
      [
        'recipes/mapping/flow.json /flows/server/destinations/ga4/config/mapping/*/complete/data reads data.coupon, which contract default for order complete does not define',
      ],
    ],
    [
      'contract keys and types match the default contracts',
      variant(contractRecipe, {
        [`${rule}/properties/data/properties/id/anyOf`]: [{ type: 'string' }],
      }),
      [
        `recipes/write-your-tracking-plan-as-a-contract/flow.json ${rule}/properties/data/properties/id/anyOf: the check does not follow anyOf`,
      ],
    ],
    [
      'contract keys and types match the default contracts',
      variant(contractRecipe, {
        [`${rule}/properties/nested/contains/properties/entity/enum`]: [
          'product',
          'gift',
        ],
      }),
      [
        `recipes/write-your-tracking-plan-as-a-contract/flow.json ${rule}/properties/nested/contains/properties/entity/enum: gift is not in the enum of the default contract ecommerce`,
      ],
    ],
  ] as const)('%s names the file and pointer', (name, recipe, problems) => {
    expect(run(name, recipe)).toEqual(problems);
  });

  it('fails a contract edited in a dependent, naming both files, both pointers and the first difference', () => {
    const edited = variant(mapping, {
      '/contract/default/events/order/complete/properties/data/properties/currency/type':
        'number',
    });
    expect(needProblems(edited, fixtures)).toEqual([
      [
        'recipes/mapping/flow.json /contract/default (need "plan")',
        '  differs from recipes/write-your-tracking-plan-as-a-contract/flow.json /contract/default',
        '  first difference at /events/order/complete/properties/data/properties/currency/type',
        "  RECORD=1 npx jest src/__tests__/unit/examples/recipes.test.ts writes the provider's value",
      ].join('\n'),
    ]);
  });

  it('refuses recipes that need each other in a cycle', () => {
    const cycle = variant(
      mapping,
      {},
      {
        '/needs/0/from': { recipe: 'guard' },
      },
    );
    expect(() => providersFirst([cycle, guard])).toThrow(
      'recipes need each other in a cycle: mapping -> guard -> mapping',
    );
  });

  it('RECORD writes each provider value into its dependents, providers first, keeping examples and own parts', () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'recipes-record-'));
    try {
      // The mapping's GA4 step drifted from the package and its rule changed;
      // the guard copies the mapping's step only after the mapping is fixed.
      const drifted = variant(mapping, {
        '/flows/server/destinations/ga4/config/settings/measurementId':
          'G-OTHER',
        [`${items}/item_name`]: 'data.id',
        '/contract/default/description': 'Drifted.',
      });
      const stale = variant(guard, {
        '/flows/server/destinations/warehouse/config/settings/projectId':
          'stale',
      });
      for (const recipe of [stale, drifted]) {
        fs.mkdirSync(path.join(dir, recipe.id));
        fs.writeFileSync(
          path.join(dir, recipe.id, 'flow.json'),
          JSON.stringify(recipe.flow),
        );
      }
      recordNeeds([stale, drifted, contractRecipe], dir);

      const written = [stale, drifted].map((recipe) => ({
        ...recipe,
        flow: validateFlowConfig(
          JSON.parse(
            fs.readFileSync(path.join(dir, recipe.id, 'flow.json'), 'utf8'),
          ),
        ),
      }));
      const all = [...written, contractRecipe];
      expect(written.flatMap((recipe) => needProblems(recipe, all))).toEqual(
        [],
      );
      const [guardWritten, mappingWritten] = written;
      expect(resolvePointer(mappingWritten.flow, `${items}/item_name`)).toBe(
        'data.id',
      );
      expect(resolvePointer(guardWritten.flow, `${items}/item_name`)).toBe(
        'data.id',
      );
      for (const pointer of [
        '/flows/server/destinations/ga4/before',
        ga4Examples,
        '/flows/server/transformers/validate',
      ])
        expect(resolvePointer(guardWritten.flow, pointer)).toEqual(
          resolvePointer(guard.flow, pointer),
        );
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });
});
