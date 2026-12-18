/**
 * Recipes: one task each, as a complete flow file (`flow.json`) beside what
 * an agent decides and merges with (`recipe.json`), in this package's
 * `recipes/<id>/`. Each file is checked at import; the cli's recipe suites
 * hold every rule a recipe keeps.
 */

import type { Flow } from './types';
import { isObject } from './is';
import { composeQuickstart } from './quickstart';
import { resolvePointer } from './resolvePointer';
import { safeParseConfig } from './schemas/flow';
import { z } from './schemas/validation';

import contractFlow from '../recipes/write-your-tracking-plan-as-a-contract/flow.json';
import contractMeta from '../recipes/write-your-tracking-plan-as-a-contract/recipe.json';
import purchasesFlow from '../recipes/send-purchases-with-items-to-ga4/flow.json';
import purchasesMeta from '../recipes/send-purchases-with-items-to-ga4/recipe.json';
import keepBrokenFlow from '../recipes/keep-broken-events-from-vendors/flow.json';
import keepBrokenMeta from '../recipes/keep-broken-events-from-vendors/recipe.json';

const Id = z.string().regex(/^[a-z0-9]+(-[a-z0-9]+)*$/);
const Text = z.string().trim().min(1);
const Pointer = z.string().regex(/^\//);

const NeedSchema = z.strictObject({
  id: Id,
  what: Text,
  pointer: Pointer,
  from: z.union([
    z.strictObject({ recipe: Id }),
    z.strictObject({ package: Text, export: Text.optional() }),
  ]),
});

const PartSchema = z.strictObject({
  id: Id,
  pointer: Pointer,
  note: Text,
  docs: z.array(z.strictObject({ page: Text, anchor: Text.optional() })).min(1),
  chain: z.enum(['first', 'last']).optional(),
});

export const RecipeMetaSchema = z.strictObject({
  id: Id,
  question: Text,
  summary: Text,
  when: z.array(Text).max(4),
  skip: z.array(Text).max(4),
  needs: z.array(NeedSchema),
  parts: z.array(PartSchema),
});

export type RecipeMeta = z.infer<typeof RecipeMetaSchema>;
export type RecipeNeed = z.infer<typeof NeedSchema>;
export type RecipePart = z.infer<typeof PartSchema>;

export interface Recipe {
  id: string;
  meta: RecipeMeta;
  flow: Flow.Json;
}

/** A JSON import widens its literals, so the flow schema narrows it back. */
function isFlowJson(value: unknown): value is Flow.Json {
  return safeParseConfig(value).success;
}

function issues(error: z.ZodError | undefined): string {
  return (error?.issues ?? [])
    .map((issue) => `${issue.path.join('.') || 'root'}: ${issue.message}`)
    .join('; ');
}

function recipe(folder: string, meta: unknown, flow: unknown): Recipe {
  const parsed = RecipeMetaSchema.safeParse(meta);
  if (!parsed.success)
    throw new Error(`recipes/${folder}/recipe.json: ${issues(parsed.error)}`);
  if (parsed.data.id !== folder)
    throw new Error(
      `recipes/${folder}/recipe.json: id ${parsed.data.id} is not the folder name`,
    );
  if (!isFlowJson(flow))
    throw new Error(
      `recipes/${folder}/flow.json: ${issues(safeParseConfig(flow).error)}`,
    );
  return { id: folder, meta: parsed.data, flow };
}

export const recipes: Recipe[] = [
  recipe('write-your-tracking-plan-as-a-contract', contractMeta, contractFlow),
  recipe('send-purchases-with-items-to-ga4', purchasesMeta, purchasesFlow),
  recipe('keep-broken-events-from-vendors', keepBrokenMeta, keepBrokenFlow),
];

function isPackageMeta(value: unknown): value is Flow.PackageMeta {
  return (
    isObject(value) &&
    typeof value.package === 'string' &&
    typeof value.version === 'string' &&
    (value.type === undefined || typeof value.type === 'string') &&
    (value.platform === undefined ||
      (Array.isArray(value.platform) &&
        value.platform.every((item) => typeof item === 'string'))) &&
    (value.exports === undefined || isObject(value.exports))
  );
}

/** The shape composeQuickstart reads; it checks the values itself. */
function isMinimalExample(value: unknown): value is Flow.MinimalExample {
  return (
    isObject(value) &&
    isObject(value.settings) &&
    (value.secrets === undefined || isObject(value.secrets)) &&
    (value.config === undefined || isObject(value.config))
  );
}

/**
 * The value a need's provider defines: for a recipe, the value at the
 * need's pointer in its flow.json without `examples`; for a package, the
 * destination step `composeQuickstart` builds from its `examples.minimal`
 * (per export: `exportExamples.<export>.minimal`), read from the package's
 * walkerOS.json, which `walkerOSJson` returns by package name.
 */
export function providerValue(
  all: Recipe[],
  need: RecipeNeed,
  walkerOSJson?: (packageName: string) => unknown,
): unknown {
  const { from } = need;
  if ('recipe' in from) {
    const provider = all.find((r) => r.id === from.recipe);
    if (!provider)
      throw new Error(
        `need "${need.id}" names the recipe ${from.recipe}, which does not exist`,
      );
    const value = resolvePointer(provider.flow, need.pointer);
    if (value === undefined)
      throw new Error(
        `need "${need.id}": recipes/${from.recipe}/flow.json has nothing at ${need.pointer}`,
      );
    if (!isObject(value)) return value;
    const rest = { ...value };
    delete rest.examples;
    return rest;
  }

  const name = `${from.package}${from.export ? ` export ${from.export}` : ''}`;
  if (!walkerOSJson)
    throw new Error(
      `need "${need.id}" is met by ${name}: pass a reader of its walkerOS.json`,
    );
  const data = walkerOSJson(from.package);
  const doc = isObject(data) ? data : {};
  const examples =
    from.export === undefined
      ? doc.examples
      : isObject(doc.exportExamples)
        ? doc.exportExamples[from.export]
        : undefined;
  const minimal = isObject(examples) ? examples.minimal : undefined;
  if (!isPackageMeta(doc.$meta))
    throw new Error(`${name}: its walkerOS.json has no $meta`);
  if (!isMinimalExample(minimal))
    throw new Error(`${name}: its walkerOS.json has no minimal example`);
  const { flow } = composeQuickstart(doc.$meta, minimal, from.export);
  const [step] = Object.values(flow.flows.default?.destinations ?? {});
  return step;
}
