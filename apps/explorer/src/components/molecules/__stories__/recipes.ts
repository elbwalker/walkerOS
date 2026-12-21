import { recipes, type Recipe } from '@walkeros/core/dev';
import type { FlowProvider } from '../flow-map/fromFlow';

function recipe(id: string): Recipe {
  const found = recipes.find((r) => r.id === id);
  if (!found) throw new Error(`no recipe ${id} in @walkeros/core/dev`);
  return found;
}

const contractRecipe = recipe('write-your-tracking-plan-as-a-contract');
const keepBrokenRecipe = recipe('keep-broken-events-from-vendors');

export const contract = {
  flow: contractRecipe.flow,
};

export const purchases = {
  flow: recipe('send-purchases-with-items-to-ga4').flow,
};

export const keepBroken = {
  flow: keepBrokenRecipe.flow,
  highlight: keepBrokenRecipe.meta.parts.map((part) => part.pointer),
  from: {
    '/contract/default': {
      label: 'Tracking plan as a contract',
      href: '/docs/recipes/write-your-tracking-plan-as-a-contract',
    },
    '/flows/server/destinations/ga4': {
      label: 'GA4 purchases with items',
      href: '/docs/recipes/send-purchases-with-items-to-ga4',
    },
    '/flows/server/destinations/warehouse': {
      label: 'Google BigQuery',
      href: '/docs/destinations/server/gcp',
    },
  } satisfies Record<string, FlowProvider>,
};
