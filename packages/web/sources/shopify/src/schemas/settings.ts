import { schemas, z } from '@walkeros/core/dev';

/** Mirrors: types.ts Settings */
export const SettingsSchema = z
  .object({
    categoryMap: z
      .record(z.string(), z.string())
      .optional()
      .describe(
        "Shopify's consent keys (keys) to walkerOS consent groups (values), merged over the default: analyticsProcessingAllowed to analytics, marketingAllowed and saleOfDataAllowed to marketing, preferencesProcessingAllowed to functional. With two keys on one group any denial denies.",
      ),
    mapping: z
      .record(z.string(), schemas.MappingSchemas.RuleSchema)
      .optional()
      .describe(
        "Rules by Shopify event name (product_viewed, or a shop's own my_store:size_guide), '*' for every event without one. A rule replaces the default unless it sets extend or remove. name, data, policy (event path to value, e.g. user.email) and ignore have an effect here, a rule's other keys have none. Values read Shopify's event without its nulls, with ids as text.",
      ),
  })
  .strict()
  .describe(
    "Shopify source: reads the queue of a Shopify custom pixel and turns its entries into walkerOS events and the visitor's consent.",
  );

export type Settings = z.infer<typeof SettingsSchema>;
