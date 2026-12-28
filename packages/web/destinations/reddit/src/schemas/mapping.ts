import { z } from '@walkeros/core/dev';

/** Reddit takes no rule settings: a rule's name is the event, its data the fields. */
export const MappingSchema = z.object({});

export type Mapping = z.infer<typeof MappingSchema>;
