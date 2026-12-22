import { schemas, z } from '@walkeros/core/dev';

/**
 * LinkedIn Conversions API Mapping Schema
 *
 * Per-event override for conversion rule, value, and currency.
 * The `conversion` field is a mapping value that resolves to an object
 * with optional `id`, `value`, and `currency` keys.
 */
export const MappingSchema = z.object({
  conversion: schemas.MappingSchemas.ValueSchema.describe(
    'Per-event conversion override with id (the conversion rule ID, default conversionRuleId), value and currency, a mapping value resolved against the event (like { "map": { "value": "data.value", "currency": "data.currency" } }). A value without a currency is sent without one',
  ).optional(),
});

export type Mapping = z.infer<typeof MappingSchema>;
