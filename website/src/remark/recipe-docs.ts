/**
 * The recipes of packages/core/recipes as the docs show them: each
 * with the owner pages of its parts, the provider page of each need, the
 * recipes that need it and its proof rows. Read by the flow-snippets remark
 * plugin (the recipe tags), the export-flow-snippets rehype plugin (the
 * Markdown twin) and apps/scripts/validate-docs.ts, so all three judge a
 * recipe alike.
 */

import { existsSync, readdirSync, readFileSync } from 'fs';
import { join } from 'path';
import matter from 'gray-matter';
import {
  recipes,
  type Recipe,
  type RecipeNeed,
  type RecipePart,
} from '@walkeros/core/dev';
import {
  flowMapProps,
  proofRows,
  type ProofRow,
} from '../../../apps/explorer/src/components/molecules/flow-map/fromFlow';
import { headingAnchor } from '../components/snippets/flow-complete';

const DOCS = 'website/docs';
const SITE_DOCS = 'https://www.walkeros.io/docs/';

/** A docs page: its sidebar label (or title) and its path from the site root. */
export interface DocLink {
  label: string;
  href: string;
}

export interface RecipeDoc {
  recipe: Recipe;
  /** The one flow of the recipe file. */
  flowName: string;
  parts: (RecipePart & { links: DocLink[] })[];
  needs: (RecipeNeed & { provider: DocLink })[];
  /** The pages of the recipes whose needs name this one. */
  usedBy: DocLink[];
  rows: ProofRow[];
}

export interface RecipeProblem {
  /** Relative to the repository root. */
  file: string;
  message: string;
}

/** The unversioned URL of a recipe file, served from the latest release. */
export function recipeFileUrl(id: string): string {
  return `https://cdn.jsdelivr.net/npm/@walkeros/core/recipes/${id}/flow.json`;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

/** A docs page by id (`transformers/validate`, `mapping`): its label and heading anchors. */
function readPage(
  root: string,
  page: string,
): { label: string; anchors: Set<string> } | undefined {
  const file = [`${DOCS}/${page}.mdx`, `${DOCS}/${page}/index.mdx`].find(
    (candidate) => existsSync(join(root, candidate)),
  );
  if (!file) return undefined;
  const { data, content } = matter(readFileSync(join(root, file), 'utf-8'));
  const label =
    [data.sidebar_label, data.title].find(
      (value): value is string => typeof value === 'string',
    ) ?? page;
  const anchors = new Set<string>();
  let fenced = false;
  for (const line of content.split('\n')) {
    if (/^\s*(```|~~~)/.test(line)) fenced = !fenced;
    const heading = fenced ? null : /^#{1,6}\s+(.+?)\s*$/.exec(line);
    if (!heading) continue;
    const explicit = /\{#([^}]+)\}$/.exec(heading[1]);
    anchors.add(
      explicit
        ? explicit[1]
        : headingAnchor(heading[1].replace(/\[([^\]]*)\]\([^)]*\)/g, '$1')),
    );
  }
  return { label, anchors };
}

/** The docs page a package names as its own in package.json `walkerOS.docs`. */
function packagePage(root: string, name: string): string | undefined {
  const file = join(root, 'node_modules', name, 'package.json');
  if (!existsSync(file)) return undefined;
  const pkg: unknown = JSON.parse(readFileSync(file, 'utf-8'));
  const docs =
    isRecord(pkg) && isRecord(pkg.walkerOS) ? pkg.walkerOS.docs : undefined;
  return typeof docs === 'string' && docs.startsWith(SITE_DOCS)
    ? docs.slice(SITE_DOCS.length)
    : undefined;
}

/**
 * Every recipe as the docs show it, and every problem that keeps one from
 * showing: a recipe without its page, a page among the recipes that is no
 * recipe, a docs page or heading a part names that does not exist, a need
 * whose provider has no page, a file with more than one flow, and a flow
 * explorer cannot draw or prove.
 */
export function recipeDocs(root: string): {
  docs: Map<string, RecipeDoc>;
  problems: RecipeProblem[];
} {
  const docs = new Map<string, RecipeDoc>();
  const problems: RecipeProblem[] = [];
  const pages = new Map<string, DocLink>();

  for (const { id } of recipes) {
    const page = readPage(root, `recipes/${id}`);
    if (page) pages.set(id, { label: page.label, href: `/docs/recipes/${id}` });
    else
      problems.push({
        file: `${DOCS}/recipes/${id}.mdx`,
        message: `recipe ${id} has no page`,
      });
  }
  const dir = join(root, DOCS, 'recipes');
  for (const name of existsSync(dir) ? readdirSync(dir) : []) {
    const id = name.replace(/\.mdx$/, '');
    if (
      name.startsWith('_') ||
      !name.endsWith('.mdx') ||
      id === 'index' ||
      recipes.some((recipe) => recipe.id === id)
    )
      continue;
    problems.push({
      file: `${DOCS}/recipes/${name}`,
      message: `${id} is not a recipe in packages/core/recipes`,
    });
  }

  for (const recipe of recipes) {
    const at = (file: string, message: string) =>
      problems.push({
        file: `packages/core/recipes/${recipe.id}/${file}`,
        message,
      });
    const link = (page: string, anchor?: string): DocLink[] => {
      const found = readPage(root, page);
      if (!found) {
        at('recipe.json', `docs page ${page} does not exist`);
        return [];
      }
      if (anchor !== undefined && !found.anchors.has(anchor)) {
        at('recipe.json', `docs page ${page} has no heading #${anchor}`);
        return [];
      }
      return [
        {
          label: found.label,
          href: `/docs/${page}${anchor === undefined ? '' : `#${anchor}`}`,
        },
      ];
    };
    const providerOf = (need: RecipeNeed): DocLink[] => {
      const { from } = need;
      if ('recipe' in from) {
        const page = pages.get(from.recipe);
        if (page) return [page];
        at(
          'recipe.json',
          `need "${need.id}": recipe ${from.recipe} has no page`,
        );
        return [];
      }
      const page = packagePage(root, from.package);
      if (page) return link(page);
      at(
        'recipe.json',
        `need "${need.id}": ${from.package} names no page under ${SITE_DOCS} in its package.json walkerOS.docs`,
      );
      return [];
    };

    const parts = recipe.meta.parts.map((part) => ({
      ...part,
      links: part.docs.flatMap((doc) => link(doc.page, doc.anchor)),
    }));
    const needs = recipe.meta.needs.flatMap((need) =>
      providerOf(need).map((provider) => ({ ...need, provider })),
    );
    const flowNames = Object.keys(recipe.flow.flows);
    if (flowNames.length !== 1) {
      at(
        'flow.json',
        `holds ${flowNames.length} flows; the docs show a recipe file with one`,
      );
      continue;
    }
    const flowName = flowNames[0];
    let rows: ProofRow[];
    try {
      flowMapProps(recipe.flow, flowName, {
        highlight: parts.map((part) => part.pointer),
        from: Object.fromEntries(
          needs.map((need) => [need.pointer, need.provider]),
        ),
      });
      rows = proofRows(recipe.flow, flowName);
    } catch (error) {
      at(
        'flow.json',
        `explorer cannot draw or prove it: ${error instanceof Error ? error.message : String(error)}`,
      );
      continue;
    }
    const usedBy = recipes
      .filter((other) =>
        other.meta.needs.some(
          ({ from }) => 'recipe' in from && from.recipe === recipe.id,
        ),
      )
      .flatMap((other) => pages.get(other.id) ?? []);
    docs.set(recipe.id, { recipe, flowName, parts, needs, usedBy, rows });
  }

  return { docs, problems };
}
