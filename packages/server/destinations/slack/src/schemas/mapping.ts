import { z } from '@walkeros/core/dev';

export const MappingSchema = z.object({
  channel: z
    .string()
    .describe(
      'Override the destination channel for this rule. Web API mode only: a webhook posts to its own channel, so webhook mode fails the start with it.',
    )
    .optional(),
  text: z
    .string()
    .describe(
      'Override the text template for this rule. Supports `${data.field}` interpolation; each value is escaped, so its &, < and > show as written.',
    )
    .optional(),
  blocks: z
    .array(z.record(z.string(), z.unknown()))
    .describe('Override Block Kit blocks for this rule.')
    .optional(),
  threadTs: z
    .string()
    .describe(
      'thread_ts of the parent message, to post as a reply in its thread. A fixed value, sent as written (not read from the event).',
    )
    .optional(),
  replyBroadcast: z
    .boolean()
    .describe('Also broadcast the threaded reply back to the channel.')
    .optional(),
  ephemeral: z
    .boolean()
    .describe(
      'Send via chat.postEphemeral. Requires `user`. Web API mode only.',
    )
    .optional(),
  user: z
    .string()
    .describe(
      'Slack user ID for ephemeral or DM delivery. A fixed value, sent as written (not read from the event). Web API mode only.',
    )
    .optional(),
  dm: z
    .boolean()
    .describe(
      'Send as DM via conversations.open + chat.postMessage. Requires `user`. Web API mode only.',
    )
    .optional(),
});

export type Mapping = z.infer<typeof MappingSchema>;
