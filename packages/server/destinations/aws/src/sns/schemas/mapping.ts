import { z } from '@walkeros/core/dev';

/**
 * SNS Mapping Schema.
 *
 * `messageAttributes` is `Mapping.Map`: each value resolves per event to a
 * string, a number, a boolean, a list or the SDK's `{ DataType, StringValue }` shape. The
 * schema accepts any structure; the push checks what it resolved to.
 *
 * `messageGroupId` and `messageDeduplicationId` are `Mapping.Value`: a string
 * path or a value-config object.
 */
export const MappingSchema = z.object({
  messageAttributes: z.record(z.string(), z.unknown()).optional(),
  messageGroupId: z.unknown().optional(),
  messageDeduplicationId: z.unknown().optional(),
});

export type Mapping = z.infer<typeof MappingSchema>;
