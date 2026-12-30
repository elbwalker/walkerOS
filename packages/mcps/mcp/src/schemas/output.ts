import { z } from 'zod';

/**
 * The `_hints` that `mcpResult` adds to the structured content. The SDK
 * publishes a shape as a closed object, so every shape of a tool that answers
 * with hints declares it.
 */
export const HintsField = z
  .object({
    next: z.array(z.string()).optional(),
    warnings: z.array(z.string()).optional(),
  })
  .optional()
  .describe('Suggested next steps');

// CLI tool output shapes
const ValidateIssueFields = {
  path: z.string(),
  message: z.string(),
  value: z.unknown().optional(),
  code: z
    .string()
    .optional()
    .describe('Stable code (the documented validate code list)'),
  keyword: z
    .string()
    .optional()
    .describe('JSON Schema keyword of an ENTRY_SCHEMA finding'),
};

export const ValidateOutputShape = {
  valid: z.boolean().describe('Whether validation passed'),
  type: z
    .union([
      z.enum(['contract', 'entry', 'event', 'flow', 'mapping']),
      z.string().regex(/^(destinations|sources|transformers)\.\w+$/),
    ])
    .describe('What was validated'),
  errors: z.array(z.object(ValidateIssueFields)).describe('Validation errors'),
  warnings: z
    .array(
      z.object({
        ...ValidateIssueFields,
        suggestion: z.string().optional(),
      }),
    )
    .describe('Validation warnings'),
  details: z
    .object({
      scope: z
        .object({
          flows: z.array(z.string()),
          entry: z
            .object({
              section: z.string().optional(),
              key: z.string(),
              flows: z.array(z.string()),
              searchedFlows: z.array(z.string()),
            })
            .optional(),
          checks: z.array(z.string()),
          offline: z.literal(true).optional(),
        })
        .optional()
        .describe('What the run covered'),
      skipped: z
        .array(
          z.object({
            path: z.string(),
            check: z.string(),
            reason: z.string(),
            code: z.string(),
          }),
        )
        .optional()
        .describe('Checks in scope that did not run, with the reason'),
      deferred: z
        .array(z.object({ path: z.string(), reference: z.string() }))
        .optional()
        .describe('Values known only at runtime, not schema-checked'),
    })
    .catchall(z.unknown())
    .describe('Additional validation details'),
  _hints: HintsField,
};

export const BundleOutputShape = {
  success: z.boolean().describe('Whether bundling succeeded'),
  totalSize: z.number().optional().describe('Total bundle size in bytes'),
  buildTime: z.number().optional().describe('Build time in milliseconds'),
  packages: z
    .array(
      z.object({
        name: z.string(),
      }),
    )
    .optional()
    .describe('Names of packages included in the bundle'),
  treeshakingEffective: z
    .boolean()
    .optional()
    .describe('Whether tree-shaking was effective'),
  message: z.string().optional().describe('Status message'),
  _hints: HintsField,
};

export const SimulateOutputShape = {
  success: z.boolean().describe('Whether simulation succeeded'),
  error: z.string().optional().describe('Error message if failed'),
  summary: z.string().describe('One-line result summary'),
  destinations: z
    .record(
      z.string(),
      z.object({
        received: z
          .boolean()
          .describe('Whether destination received the event'),
        calls: z.number().describe('Number of API calls made'),
        payload: z
          .unknown()
          .optional()
          .describe('All intercepted API calls (only when verbose: true)'),
      }),
    )
    .optional()
    .describe('Per-destination results'),
  capturedEvents: z
    .array(z.record(z.string(), z.unknown()))
    .optional()
    .describe('Events captured by source simulation'),
  calls: z
    .array(z.unknown())
    .optional()
    .describe(
      'Calls a simulated source made on its mock env (only when verbose: true)',
    ),
  skipped: z
    .object({
      reason: z.enum(['consent', 'pending']),
      required: z.record(z.string(), z.boolean()).optional(),
      granted: z.record(z.string(), z.boolean()).optional(),
      require: z.array(z.string()).optional(),
    })
    .optional()
    .describe(
      'Why the destination sent nothing: a consent skip, or waiting for its require',
    ),
  duration: z.number().optional().describe('Simulation duration in ms'),
  _hints: HintsField,
};

export const PushOutputShape = {
  success: z.boolean().describe('Whether push succeeded'),
  elbResult: z.unknown().optional().describe('Push result from the collector'),
  duration: z.number().describe('Push duration in milliseconds'),
  error: z.string().optional().describe('Error message if push failed'),
};

// Examples List output shape
export const ExamplesListOutputShape = {
  flow: z.string().describe('Flow name'),
  count: z.number().describe('Number of examples found'),
  examples: z
    .array(
      z.object({
        step: z.string().describe('Step location (e.g., "destination.gtag")'),
        stepType: z
          .enum(['source', 'transformer', 'destination'])
          .describe('Step type'),
        stepName: z.string().describe('Step name'),
        exampleName: z.string().describe('Example name'),
        source: z
          .enum(['inline', 'package'])
          .describe(
            'Where the example came from: "inline" (defined in the flow step) or "package" (shipped by the referenced package)',
          ),
        version: z
          .string()
          .optional()
          .describe(
            'The package version the example was read from; package examples only',
          ),
        title: z.string().optional().describe('Human-readable title if set'),
        description: z
          .string()
          .optional()
          .describe('Short human-readable description'),
        public: z
          .boolean()
          .optional()
          .describe(
            'Whether the example is public (defaults to true if omitted)',
          ),
        hasIn: z.boolean().describe('Whether the example has an input value'),
        hasOut: z.boolean().describe('Whether the example has an output value'),
        hasMapping: z
          .boolean()
          .describe('Whether the example has a mapping configuration'),
        hasTrigger: z
          .boolean()
          .describe('Whether the example has trigger metadata'),
        hasSettings: z
          .boolean()
          .describe('Whether the example has its own step settings'),
        hasConfig: z
          .boolean()
          .describe('Whether the example has its own step config keys'),
        in: z.unknown().optional().describe('Input event data'),
        out: z.unknown().optional().describe('Expected output data'),
        mapping: z
          .unknown()
          .optional()
          .describe('Mapping configuration for destinations'),
        trigger: z
          .object({
            type: z.string().optional(),
            options: z.unknown().optional(),
          })
          .optional()
          .describe('Trigger metadata for source simulation'),
        settings: z
          .unknown()
          .optional()
          .describe(
            "The example's own step settings, merged over the step's config.settings one level deep",
          ),
        config: z
          .record(z.string(), z.unknown())
          .optional()
          .describe(
            "The example's own step config keys, each replacing the step's",
          ),
      }),
    )
    .describe('Step examples'),
  _hints: HintsField,
};
