import { z } from '@walkeros/core/dev';

export const MappingSchema = z.object({
  identify: z
    .unknown()
    .describe(
      'Per-event identify attributes. Resolves to { email?, first_name?, ... }. Needs a customerId. Customer.io answers 200 and drops an update that names two people, such as an email that belongs to someone else. Use with silent: true on login/identify events.',
    )
    .optional(),
  page: z
    .unknown()
    .describe(
      'Per-event page view. Resolves to { url, ... }: a Customer.io page event with the url as its name and the other fields as its data. Needs a customerId and a url. Use with silent: true.',
    )
    .optional(),
  destroy: z
    .boolean()
    .describe(
      'Permanently delete the person from Customer.io. Set true on delete events. Needs a customerId and silent: true: a rule that also tracks, identifies, sends a page or adds a device fails, since that could create the person again. settings.identify is not sent.',
    )
    .optional(),
  suppress: z
    .boolean()
    .describe(
      'Suppress the person; unlike destroy, the id cannot be re-added, and Customer.io answers 200 to later calls for it and ignores them. Needs a customerId and silent: true, and fails beside the same calls as destroy.',
    )
    .optional(),
  unsuppress: z
    .boolean()
    .describe(
      'Undo a suppress for the person. Needs a customerId. Set true with silent: true.',
    )
    .optional(),
  addDevice: z
    .unknown()
    .describe(
      'Register push device. Resolves to { deviceId, platform, data? }. Needs a customerId. Use with silent: true.',
    )
    .optional(),
  deleteDevice: z
    .unknown()
    .describe(
      'Remove push device. Resolves to { deviceId }. Needs a customerId. Use with silent: true.',
    )
    .optional(),
  merge: z
    .unknown()
    .describe(
      'Merge duplicate profiles. Resolves to { primaryType, primaryId, secondaryType, secondaryId }, each type id, email or cio_id. The secondary is deleted and cannot be restored. Customer.io answers 200 and merges nothing when the primary does not exist yet, as right after the identify that creates it. Use with silent: true.',
    )
    .optional(),
  sendEmail: z
    .unknown()
    .describe(
      'Send transactional email. Resolves to { to, identifiers, transactional_message_id, message_data? }, or with body, subject and from instead of transactional_message_id. Requires appApiKey. Use with silent: true.',
    )
    .optional(),
  sendPush: z
    .unknown()
    .describe(
      'Send transactional push. Resolves to { identifiers, transactional_message_id, message_data? }. Requires appApiKey. Use with silent: true.',
    )
    .optional(),
});

export type Mapping = z.infer<typeof MappingSchema>;
