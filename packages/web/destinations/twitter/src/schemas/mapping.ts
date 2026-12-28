import { ENV_MARKER_PREFIX } from '@walkeros/core';
import { schemas, z } from '@walkeros/core/dev';

const { ValueConfigSchema, ValueSchema } = schemas.MappingSchemas;

const FIXED_OR_REFERENCE = new RegExp(
  `^(\\$|${ENV_MARKER_PREFIX}|[tT][wW]-[a-zA-Z0-9]+-[a-zA-Z0-9]+$)`,
);

/**
 * A plain text is a path into the event, so a plain Event ID would resolve to
 * nothing, and a fixed one has to look like one or come from a reference:
 * $code:, or $env, which the CLI replaces with its marker before it validates.
 */
const EventIdSchema = z.union([
  z.string().regex(/^(?![tT][wW]-)/),
  ValueConfigSchema.and(
    z.looseObject({
      value: z.string().regex(FIXED_OR_REFERENCE).optional(),
    }),
  ),
  z.array(ValueSchema),
]);

/** The rule settings of the server destination that the pixel has a place for. */
export const MappingSchema = z
  .object({
    eventId: EventIdSchema.describe(
      'The Event ID of this conversion in X\'s Events Manager, a mapping value: a fixed one is written { "value": "tw-o8z6j-o8z21" }, a plain text is a path into the event',
    ),
    value: ValueSchema.describe(
      'The amount of the conversion, a mapping value (like data.value)',
    ).optional(),
    currency: ValueSchema.describe(
      'The currency of value, an uppercase ISO 4217 code, a mapping value (like data.currency)',
    ).optional(),
    description: ValueSchema.describe(
      'A text about the conversion, a mapping value',
    ).optional(),
  })
  .strict();

export type Mapping = z.infer<typeof MappingSchema>;
