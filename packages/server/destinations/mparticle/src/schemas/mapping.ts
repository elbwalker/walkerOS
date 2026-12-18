import { schemas, z } from '@walkeros/core/dev';
import { USER_IDENTITY_KEYS } from '../batch';
import { CustomEventTypeSchema, EventTypeSchema } from './primitives';

export const MappingSchema = z.object({
  eventType: EventTypeSchema.describe(
    "Per-event mParticle event type. Default: 'custom_event'.",
  ).optional(),
  customEventType: CustomEventTypeSchema.describe(
    "Custom event type category for 'custom_event'. Default: 'other'.",
  ).optional(),
  commerce: z
    .unknown()
    .describe(
      'Mapping value resolving to the commerce fields (product_action, currency_code, products, ...) for a commerce_event.',
    )
    .optional(),
  screenName: schemas.MappingSchemas.ValueSchema.describe(
    "Mapping value resolving to a screen_view's screen_name (like 'data.title'). Default: the rule name or the event name.",
  ).optional(),
  userIdentities: z
    .partialRecord(
      z.enum(USER_IDENTITY_KEYS),
      schemas.MappingSchemas.ValueSchema,
    )
    .describe(
      'Per-event override mapping for user_identities, merged over settings.userIdentities; any key outside mParticle identity types is left out.',
    )
    .optional(),
  userAttributes: z
    .unknown()
    .describe('Per-event override mapping for user_attributes.')
    .optional(),
});

export type Mapping = z.infer<typeof MappingSchema>;
