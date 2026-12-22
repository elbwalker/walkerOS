import { z } from '@walkeros/core/dev';
import { EventTypeSchema } from './primitives';

/**
 * Bing UET CAPI Mapping Schema
 * Per-event overrides.
 */
export const MappingSchema = z.object({
  eventType: EventTypeSchema.describe(
    'Event type, pageLoad or custom. Default: pageLoad for a page view, custom for every other event',
  ).optional(),
});

/**
 * Type inference from MappingSchema
 */
export type Mapping = z.infer<typeof MappingSchema>;
