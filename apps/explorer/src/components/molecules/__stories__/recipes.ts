import { recipes, type Recipe, type RecipePart } from '@walkeros/core/dev';
import type { FlowProvider } from '../flow-map/fromFlow';
import type { FlowViewPart } from '../flow-view';

function recipe(id: string): Recipe {
  const found = recipes.find((r) => r.id === id);
  if (!found) throw new Error(`no recipe ${id} in @walkeros/core/dev`);
  return found;
}

function parts(list: RecipePart[]): FlowViewPart[] {
  return list.map(({ id, pointer, note, chain, docs }) => ({
    id,
    pointer,
    note,
    ...(chain ? { chain } : {}),
    docs: docs.map(({ page, anchor }) => ({
      label: page,
      href: `/docs/${page}${anchor ? `#${anchor}` : ''}`,
    })),
  }));
}

const contractRecipe = recipe('write-your-tracking-plan-as-a-contract');
const keepBrokenRecipe = recipe('keep-broken-events-from-vendors');

export const contract = {
  flow: contractRecipe.flow,
  parts: parts(contractRecipe.meta.parts),
};

export const purchases = {
  flow: recipe('send-purchases-with-items-to-ga4').flow,
};

export const keepBroken = {
  flow: keepBrokenRecipe.flow,
  parts: parts(keepBrokenRecipe.meta.parts),
  from: {
    '/contract/default': {
      label: 'Write your tracking plan as a contract',
      href: '/docs/recipes/write-your-tracking-plan-as-a-contract',
    },
    '/flows/server/destinations/ga4': {
      label: 'the GA4 purchase recipe',
      href: '/docs/recipes/send-purchases-with-items-to-ga4',
    },
    '/flows/server/destinations/warehouse': {
      label: 'the BigQuery package',
      href: '/docs/destinations/server/gcp',
    },
  } satisfies Record<string, FlowProvider>,
};
