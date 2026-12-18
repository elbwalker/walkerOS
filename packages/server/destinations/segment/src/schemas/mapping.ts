import { z } from '@walkeros/core/dev';

export const MappingSchema = z.object({
  identify: z
    .unknown()
    .describe(
      'Per-event identity mapping. Resolves to { userId?, traits? }. Use with rule-level silent: true on login/identify events.',
    )
    .optional(),
  group: z
    .unknown()
    .describe(
      'Per-event group assignment. Resolves to { groupId, traits? }. Use with rule-level silent: true on company/team events.',
    )
    .optional(),
  page: z
    .unknown()
    .describe(
      'Per-event page call. Resolves to { category?, name?, properties? } or true for minimal page(). Use with silent: true.',
    )
    .optional(),
  screen: z
    .unknown()
    .describe(
      'Per-event screen call (mobile backends). Resolves to { category?, name?, properties? } or true for minimal screen(). Use with silent: true.',
    )
    .optional(),
  context: z
    .unknown()
    .describe(
      "Per-event context, resolved against { ingest, event } and merged over settings.context. Example: { map: { userAgent: 'ingest.userAgent' } }.",
    )
    .optional(),
});

export type Mapping = z.infer<typeof MappingSchema>;
