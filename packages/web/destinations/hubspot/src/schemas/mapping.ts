import { ENV_MARKER_PREFIX } from '@walkeros/core';
import { schemas, z } from '@walkeros/core/dev';

const { ValueSchema } = schemas.MappingSchemas;

/**
 * The account shows the name with the prefix, and a copied one would get it
 * twice. A reference passes: $env comes as the marker of the CLI.
 */
const EVENT_NAME = new RegExp(
  `^(\\$|${ENV_MARKER_PREFIX}|(?!pe\\d+_)[a-z][a-z0-9_]{0,49}$)`,
);

/** The rule settings of the server destination. */
export const MappingSchema = z
  .object({
    eventName: z
      .string()
      .regex(EVENT_NAME)
      .describe(
        'The internal name of the event in HubSpot, without the prefix pe<HubID>_ (purchase_completed). Default: the walkerOS event name with underscores (order_complete)',
      )
      .optional(),
    identify: ValueSchema.describe(
      'The contact, a mapping value that resolves to { email, properties }. Wins over settings.identify',
    ).optional(),
    properties: ValueSchema.describe(
      'Further event properties, a mapping value that resolves to an object. They win over the data the rule maps',
    ).optional(),
  })
  .strict();

export type Mapping = z.infer<typeof MappingSchema>;
