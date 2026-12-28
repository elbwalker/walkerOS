import { z } from '@walkeros/core/dev';

/** No settings of its own: the rule's `name` is OpenAI's event, every field is `data`. */
export const MappingSchema = z.object({});

export type Mapping = z.infer<typeof MappingSchema>;
