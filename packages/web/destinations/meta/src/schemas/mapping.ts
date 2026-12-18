import { z } from '@walkeros/core/dev';
import { StandardEventName, CustomEventName } from './primitives';

export const MappingSchema = z
  .object({
    track: StandardEventName.describe(
      'Meta Pixel standard event name to send (like PageView or Purchase)',
    ).optional(),
    trackCustom: CustomEventName.describe(
      'Custom event name for tracking non-standard events (like NewsletterSignup)',
    ).optional(),
  })
  .refine((mapping) => !(mapping.track && mapping.trackCustom), {
    message: 'Set track or trackCustom, not both',
  })
  // The same rule in JSON Schema: a rule never requires both.
  .meta({ not: { required: ['track', 'trackCustom'] } });

export type Mapping = z.infer<typeof MappingSchema>;
