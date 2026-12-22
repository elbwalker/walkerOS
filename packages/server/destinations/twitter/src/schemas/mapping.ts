import { schemas, z } from '@walkeros/core/dev';

const { ValueSchema } = schemas.MappingSchemas;

/**
 * X (Twitter) Conversions API Mapping Schema
 *
 * Per-event override for the conversion event ID and monetary details, each a
 * mapping value resolved against the event.
 */
export const MappingSchema = z.object({
  eventId: ValueSchema.describe(
    'Conversion event ID for this event, instead of the default one (like { "value": "tw-o8z6j-purchase01" }), a mapping value',
  ).optional(),
  value: ValueSchema.describe(
    'Conversion monetary value, a mapping value (like data.value). A number is sent as a string',
  ).optional(),
  currency: ValueSchema.describe(
    'Currency of value, an uppercase ISO 4217 code sent as price_currency, a mapping value (like data.currency)',
  ).optional(),
  number_items: ValueSchema.describe(
    'Number of items in the conversion, an integer, a mapping value (like data.count)',
  ).optional(),
  description: ValueSchema.describe(
    'Free-text description of the conversion, a mapping value',
  ).optional(),
});

export type Mapping = z.infer<typeof MappingSchema>;
