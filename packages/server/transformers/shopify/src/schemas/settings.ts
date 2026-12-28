import { schemas, z } from '@walkeros/core/dev';

const SecretSchema = z.string().min(1);

/** Mirrors: types.ts Settings */
export const SettingsSchema = z
  .object({
    secret: z
      .union([SecretSchema, z.array(SecretSchema).min(1)])
      .describe(
        'Secret Shopify signs the webhooks with, e.g. "$secret.SHOPIFY_WEBHOOK_SECRET", or a list while it is rotated: any match passes. Required: without it anyone could send orders.',
      ),
    mapping: z
      .record(z.string(), schemas.MappingSchemas.RuleSchema)
      .optional()
      .describe(
        "Rules by webhook topic (orders/create), '*' for every topic without one. A rule replaces the default unless it sets extend or remove. name, data, policy (event path to value, e.g. user.email) and ignore have an effect here, a rule's other keys have none. Values read Shopify's payload without its nulls, with ids as text and money.<field> as a number in the buyer's currency.",
      ),
  })
  .strict()
  .describe(
    'Shopify transformer: checks the signature of a Shopify webhook and decodes it into a walkerOS event.',
  );

export type Settings = z.infer<typeof SettingsSchema>;
