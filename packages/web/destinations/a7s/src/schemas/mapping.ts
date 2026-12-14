import { z } from '@walkeros/core/dev';

/**
 * A7s Analytics Mapping Schema
 * A7s Analytics has no event-level mapping settings beyond standard walkerOS rules
 */
export const MappingSchema = z.object({}).meta({
  id: 'A7sMapping',
  title: 'DestinationA7s.Mapping',
  description: 'Event-level mapping configuration for A7s Analytics.',
});

/**
 * Type inference from MappingSchema
 */
export type Mapping = z.infer<typeof MappingSchema>;
