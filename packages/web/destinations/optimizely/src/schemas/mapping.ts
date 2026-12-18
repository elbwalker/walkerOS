import { z } from '@walkeros/core/dev';

export const MappingSchema = z.object({
  eventKey: z
    .string()
    .describe(
      "The Optimizely event key, an event created in your Optimizely project. Wins over the rule's name and the walkerOS event name.",
    )
    .optional(),
  revenue: z
    .unknown()
    .describe(
      'Revenue mapping. Resolves to an integer in cents (e.g. 7281 = $72.81): map a total with a fn such as Math.round(total * 100). Passed as eventTags.revenue to trackEvent(); a value that is no integer is sent as mapped with a WARN.',
    )
    .optional(),
  value: z
    .unknown()
    .describe(
      'Numeric value mapping. Resolves to a float. Passed as eventTags.value to trackEvent(); a value that is no number is sent as mapped with a WARN.',
    )
    .optional(),
  eventTags: z
    .unknown()
    .describe(
      'Additional event tags. Resolves to Record<string, unknown>. Spread into the eventTags object passed to trackEvent(); a value that is no object fails the event with mapping.',
    )
    .optional(),
  attributes: z
    .unknown()
    .describe(
      "Per-event user attributes override. Resolves to Record<string, unknown>. Applied via setAttribute() before this event's trackEvent() call.",
    )
    .optional(),
});

export type Mapping = z.infer<typeof MappingSchema>;
