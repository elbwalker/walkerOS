import { z } from '@walkeros/core/dev';

/** No settings of its own: every Microsoft field is plain `data`. */
export const MappingSchema = z.object({});

export type Mapping = z.infer<typeof MappingSchema>;
