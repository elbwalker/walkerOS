import { z } from '@walkeros/core/dev';

export const SettingsSchema = z
  .object({
    sdkKey: z
      .string()
      .min(1)
      .describe(
        'Your Optimizely Feature Experimentation SDK key. Find it in your Optimizely project under Settings > Environments.',
      ),
    userId: z
      .unknown()
      .describe(
        'walkerOS mapping value to resolve userId for experiment bucketing. Example: "user.id", or the fallback chain ["user.id", "user.device"]. A number goes out as text. An event where it resolves to nothing fails with missing-input.',
      ),
    attributes: z
      .unknown()
      .describe(
        "User attributes for audience targeting. Resolves to Record<string, unknown>. Passed to createUserContext() when the user context is created: on the first event and on every event whose userId differs from the previous event's. A value that changes while the userId stays the same is set with setAttribute(); one that stops resolving starts a new context without it.",
      )
      .optional(),
    updateInterval: z
      .number()
      .int()
      .positive()
      .describe(
        'Polling interval for datafile updates in milliseconds. Default: 60000.',
      )
      .optional(),
    autoUpdate: z
      .boolean()
      .describe('Auto-update datafile via polling. Default: true.')
      .optional(),
    batchSize: z
      .number()
      .int()
      .positive()
      .describe(
        'Batch event processor: number of events per batch. Default: 10.',
      )
      .optional(),
    flushInterval: z
      .number()
      .int()
      .positive()
      .describe(
        'Batch event processor: flush interval in milliseconds. Default: 1000.',
      )
      .optional(),
    eventStore: z
      .enum(['localStorage', 'memory'])
      .describe(
        "Where the SDK keeps events until Optimizely accepts them. 'localStorage' (the SDK default) keeps a failed event for up to 10 days and resends it on later page loads; 'memory' keeps events only while the page is open.",
      )
      .optional(),
  })
  .strict();

export type Settings = z.infer<typeof SettingsSchema>;
