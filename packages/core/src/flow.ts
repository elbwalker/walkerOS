/**
 * Flow Configuration Utilities
 *
 * Functions for resolving and processing Flow configurations.
 *
 * @packageDocumentation
 */

import type { Flow } from './types';
import { resolveContracts, type ResolveContractsOptions } from './contract';
import {
  REF_CONTRACT,
  REF_ENV,
  REF_FLOW,
  REF_SECRET,
  REF_VAR_FULL,
  REF_VAR_INLINE,
} from './references';
import { throwError } from './throwError';
import { getStepFieldRole } from './step-entry';

/**
 * Merge variables with cascade priority.
 * Later arguments have higher priority.
 */
function mergeVariables(
  ...sources: (Flow.Variables | undefined)[]
): Flow.Variables {
  const result: Flow.Variables = {};
  for (const source of sources) {
    if (source) {
      Object.assign(result, source);
    }
  }
  return result;
}

/**
 * A `$env` or `$secret` reference that cannot resolve for a build. Carries a
 * code and the referenced NAME (never a value), so build tooling can report
 * the failure structurally instead of matching message text.
 * - `MISSING_ENV`: `$env.NAME` with no value in the build env and no default.
 * - `WEB_SECRET_REF`: `$secret.NAME` in a web (non-deferred) flow.
 */
export class FlowReferenceError extends Error {
  readonly code: 'MISSING_ENV' | 'WEB_SECRET_REF';
  readonly reference: string;

  constructor(
    code: 'MISSING_ENV' | 'WEB_SECRET_REF',
    reference: string,
    message: string,
  ) {
    super(message);
    this.name = 'FlowReferenceError';
    this.code = code;
    this.reference = reference;
  }
}

/**
 * A reference cycle the resolver cannot break. Carries a code and the chain
 * of names, so tooling can report it structurally instead of matching text.
 * - `FLOW_CYCLE`: `$flow` references that reach a flow already being
 *   resolved (the entry flow included, so a flow reading itself cycles).
 * - `VAR_CYCLE`: `$var` values that reference each other.
 */
export class FlowCycleError extends Error {
  readonly code: 'FLOW_CYCLE' | 'VAR_CYCLE';
  readonly chain: string[];

  constructor(code: 'FLOW_CYCLE' | 'VAR_CYCLE', chain: string[]) {
    super(
      `Cyclic ${code === 'FLOW_CYCLE' ? '$flow' : '$var'} reference: ${chain.join(' -> ')}`,
    );
    this.name = 'FlowCycleError';
    this.code = code;
    this.chain = chain;
  }
}

/** Sentinel prefix for deferred $env resolution. Shared with CLI bundler. */
export const ENV_MARKER_PREFIX = '__WALKEROS_ENV:';

/** Sentinel prefix for deferred $secret resolution. Shared with CLI bundler. */
export const SECRET_MARKER_PREFIX = '__WALKEROS_SECRET:';

export interface ResolveOptions {
  deferred?: boolean;
  /**
   * The only source for non-deferred `$env` references: `$env.NAME` reads
   * this map, then the inline `:default`, and never the ambient environment
   * (`process.env`). Without it, a non-deferred `$env.NAME` takes its default
   * or throws `FlowReferenceError`. A runtime that means its own environment
   * passes it explicitly (`{ env: process.env }`).
   */
  env?: Readonly<Record<string, string | undefined>>;
  /**
   * When false, unresolved `$flow.X.Y` refs (unknown flow, missing key,
   * empty value) trigger {@link onWarning} and the original `$flow…` string
   * is left in place. Cycles always throw regardless of this flag.
   * Default: true (strict — throws as today).
   */
  strictFlowRefs?: boolean;
  /** Called for each unresolved $flow ref when {@link strictFlowRefs} is false. */
  onWarning?: (message: string) => void;
}

/** Format an actionable hint when `$flow.X.Y` cannot be resolved. */
function formatUnresolvedFlowMessage(
  flowName: string,
  path: string | undefined,
  reason: 'unknown-flow' | 'missing-key',
): string {
  const ref = `$flow.${flowName}${path ? `.${path}` : ''}`;
  if (reason === 'unknown-flow') {
    return `${ref} cannot resolve: flow "${flowName}" does not exist in this config.`;
  }
  // missing-key (includes empty url / missing settings.X)
  const target = path
    ? `flows.${flowName}.config.${path}`
    : `flows.${flowName}.config`;
  return `${ref} is empty. Set ${target}.`;
}

/**
 * Walk a dot-separated path into a value.
 * Throws if any intermediate segment is missing or not an object.
 */
export function walkPath(
  value: unknown,
  path: string,
  refPrefix: string,
): unknown {
  const segments = path.split('.');
  let current = value;

  for (let i = 0; i < segments.length; i++) {
    const segment = segments[i];
    if (
      current === null ||
      current === undefined ||
      typeof current !== 'object'
    ) {
      const visited = segments.slice(0, i).join('.');
      throwError(
        `Path "${path}" not found in "${refPrefix}": "${segment}" does not exist${visited ? ` in "${visited}"` : ''}`,
      );
    }
    const obj = current as Record<string, unknown>;
    if (!(segment in obj)) {
      const visited = segments.slice(0, i).join('.');
      throwError(
        `Path "${path}" not found in "${refPrefix}": "${segment}" does not exist${visited ? ` in "${visited}"` : ''}`,
      );
    }
    current = obj[segment];
  }

  return current;
}

/**
 * Resolver callback for `$flow.X.Y` references.
 *
 * Given a sibling flow name, returns its fully resolved `Flow.Config` block
 * (with `$env`/`$var`/`$contract` already resolved) as `unknown` so that
 * {@link walkPath} can traverse it. Returns `undefined` if the flow does
 * not exist. Implementations are responsible for cycle detection across
 * recursive calls.
 */
export type FlowConfigResolver = (flowName: string) => unknown;

/**
 * Resolve all dynamic patterns in a value.
 *
 * Patterns:
 * - $var.name (or $var.name.deep.path) → Look up variables[name], optional deep
 *   path walk. Whole-string match preserves the native type of the variable
 *   (object, array, number, boolean, string). Inline interpolation requires a
 *   scalar (string/number/boolean) and throws on objects/arrays. Resolution is
 *   recursive (variables may reference other variables) with cycle detection.
 * - $env.NAME or $env.NAME:default → Look up `options.env` for non-secret
 *   config, never the ambient environment
 * - $secret.NAME → Managed secret. In deferred (server) mode emits a marker the
 *   bundler turns into a runtime process.env read; the deploy pipeline injects
 *   the secret value. Throws in non-deferred (web) mode. Use for credentials.
 * - $contract.name(.path)? → Resolved contract value (when contracts available)
 * - $flow.name(.path)? → Sibling flow's resolved {@link Flow.Config} (when resolver available)
 *
 * Top-level object keys are preserved verbatim (only values are walked), so an
 * object input retains its declared shape after resolution. The overload below
 * lets callers pass a typed object (e.g. `Flow.Config`) and get the same type
 * back without an unsafe cast. Strings that are whole-pattern references may
 * resolve to arbitrary types — callers passing a typed object should not rely
 * on individual string fields being preserved as strings.
 */
function resolvePatterns<T extends object>(
  value: T,
  variables: Flow.Variables,
  options?: ResolveOptions,
  resolvedContracts?: Record<string, Flow.ContractRule>,
  resolveFlow?: FlowConfigResolver,
  varVisiting?: Set<string>,
): T;
function resolvePatterns(
  value: unknown,
  variables: Flow.Variables,
  options?: ResolveOptions,
  resolvedContracts?: Record<string, Flow.ContractRule>,
  resolveFlow?: FlowConfigResolver,
  varVisiting?: Set<string>,
): unknown;
function resolvePatterns(
  value: unknown,
  variables: Flow.Variables,
  options?: ResolveOptions,
  resolvedContracts?: Record<string, Flow.ContractRule>,
  resolveFlow?: FlowConfigResolver,
  varVisiting?: Set<string>,
): unknown {
  if (typeof value === 'string') {
    // Whole-string $var match: preserve native type, support deep paths
    const fullMatch = value.match(REF_VAR_FULL);
    if (fullMatch) {
      const path = fullMatch[1]; // e.g. "name" or "name.deep.path"
      const segments = path.split('.');
      const varName = segments[0];
      const deepPath = segments.slice(1).join('.');

      if (variables[varName] === undefined) {
        throwError(`Variable "${varName}" not found`);
      }

      const visiting = varVisiting ?? new Set<string>();
      if (visiting.has(varName)) {
        throw new FlowCycleError('VAR_CYCLE', [...visiting, varName]);
      }

      visiting.add(varName);
      let resolved: unknown;
      try {
        resolved = resolvePatterns(
          variables[varName],
          variables,
          options,
          resolvedContracts,
          resolveFlow,
          visiting,
        );
      } finally {
        visiting.delete(varName);
      }

      if (deepPath) {
        resolved = walkPath(resolved, deepPath, `$var.${varName}`);
      }

      return resolved;
    }

    // Check if entire string is a $contract reference with path
    const contractMatch = value.match(REF_CONTRACT);
    if (contractMatch && resolvedContracts) {
      const contractName = contractMatch[1];
      const path = contractMatch[2];

      if (!(contractName in resolvedContracts)) {
        throwError(`Contract "${contractName}" not found`);
      }

      let resolved: unknown = resolvedContracts[contractName];

      if (path) {
        resolved = walkPath(resolved, path, `$contract.${contractName}`);
      }

      return resolved;
    }

    // Check if entire string is a $flow reference with optional path
    const flowMatch = value.match(REF_FLOW);
    if (flowMatch) {
      const flowName = flowMatch[1];
      const path = flowMatch[2]; // 'url' or 'settings.region' or undefined
      const softMode = options?.strictFlowRefs === false;

      if (!resolveFlow) {
        throwError(
          `$flow.${flowName}${path ? `.${path}` : ''} cannot be resolved without a flow resolver`,
        );
      }

      // resolveFlow may throw on cycle — that always propagates (cycles are bugs).
      const targetConfig = resolveFlow(flowName);
      if (!targetConfig) {
        if (softMode) {
          options?.onWarning?.(
            formatUnresolvedFlowMessage(flowName, path, 'unknown-flow'),
          );
          return value;
        }
        throwError(`Flow "${flowName}" not found in $flow.${flowName}`);
      }

      let resolved: unknown = targetConfig;
      if (path) {
        if (softMode) {
          // Try to walk; if walk fails OR result is empty/undefined, soft-warn and keep original.
          try {
            resolved = walkPath(resolved, path, `$flow.${flowName}`);
          } catch {
            options?.onWarning?.(
              formatUnresolvedFlowMessage(flowName, path, 'missing-key'),
            );
            return value;
          }
          if (resolved === undefined || resolved === null || resolved === '') {
            options?.onWarning?.(
              formatUnresolvedFlowMessage(flowName, path, 'missing-key'),
            );
            return value;
          }
        } else {
          resolved = walkPath(resolved, path, `$flow.${flowName}`);
          // Empty is unresolved, as in soft mode: inlining "" would ship a
          // value the target flow never set.
          if (resolved === undefined || resolved === null || resolved === '') {
            throwError(
              formatUnresolvedFlowMessage(flowName, path, 'missing-key'),
            );
          }
        }
      }

      return resolved;
    }

    // Check if entire string is a $secret reference (whole-string only).
    // Server (deferred) → emit a marker the bundler turns into a runtime
    // process.env read. Web (non-deferred) → hard error: a secret must never
    // be inlined into a browser bundle, and we never read its value here.
    const secretMatch = value.match(REF_SECRET);
    if (secretMatch) {
      const name = secretMatch[1];
      if (options?.deferred) {
        return `${SECRET_MARKER_PREFIX}${name}`;
      }
      throw new FlowReferenceError(
        'WEB_SECRET_REF',
        name,
        `Secret "$secret.${name}" cannot be used in a web flow: secrets are never sent to the browser. Use a server flow.`,
      );
    }

    // Inline $var: must resolve to scalar
    let result = value.replace(REF_VAR_INLINE, (_match, path: string) => {
      const segments = path.split('.');
      const varName = segments[0];
      const deepPath = segments.slice(1).join('.');

      if (variables[varName] === undefined) {
        throwError(`Variable "${varName}" not found`);
      }

      const visiting = varVisiting ?? new Set<string>();
      if (visiting.has(varName)) {
        throw new FlowCycleError('VAR_CYCLE', [...visiting, varName]);
      }

      visiting.add(varName);
      let resolved: unknown;
      try {
        resolved = resolvePatterns(
          variables[varName],
          variables,
          options,
          resolvedContracts,
          resolveFlow,
          visiting,
        );
      } finally {
        visiting.delete(varName);
      }

      if (deepPath) {
        resolved = walkPath(resolved, deepPath, `$var.${varName}`);
      }

      if (
        resolved === null ||
        (typeof resolved !== 'string' &&
          typeof resolved !== 'number' &&
          typeof resolved !== 'boolean')
      ) {
        const type = Array.isArray(resolved) ? 'array' : typeof resolved;
        throwError(
          `Variable "${path}" resolves to non-scalar (${type}) and cannot be inlined into a string. Use it as a whole-string reference: "$var.${path}"`,
        );
      }

      return String(resolved);
    });

    // Replace $env.NAME or $env.NAME:default patterns
    result = result.replace(REF_ENV, (match, name, defaultValue) => {
      if (options?.deferred) {
        return defaultValue !== undefined
          ? `${ENV_MARKER_PREFIX}${name}:${defaultValue}`
          : `${ENV_MARKER_PREFIX}${name}`;
      }
      const found = options?.env?.[name];
      if (found !== undefined) return found;
      if (defaultValue !== undefined) {
        return defaultValue;
      }
      throw new FlowReferenceError(
        'MISSING_ENV',
        name,
        `Environment variable "${name}" not found and no default provided`,
      );
    });

    return result;
  }

  if (Array.isArray(value)) {
    return value.map((item) =>
      resolvePatterns(
        item,
        variables,
        options,
        resolvedContracts,
        resolveFlow,
        varVisiting,
      ),
    );
  }

  if (value !== null && typeof value === 'object') {
    const result: Record<string, unknown> = {};
    for (const [key, val] of Object.entries(value)) {
      result[key] = resolvePatterns(
        val,
        variables,
        options,
        resolvedContracts,
        resolveFlow,
        varVisiting,
      );
    }
    return result;
  }

  return value;
}

/**
 * Convert package name to valid JavaScript variable name.
 * Used for deterministic default import naming.
 * @example
 * packageNameToVariable('@walkeros/server-destination-api')
 * // → '_walkerosServerDestinationApi'
 */
export function packageNameToVariable(packageName: string): string {
  const hasScope = packageName.startsWith('@');
  const normalized = packageName
    .replace('@', '')
    .replace(/[/-]/g, '_')
    .split('_')
    .filter((part) => part.length > 0)
    .map((part, i) =>
      i === 0 ? part : part.charAt(0).toUpperCase() + part.slice(1),
    )
    .join('');

  return hasScope ? '_' + normalized : normalized;
}

/**
 * Get resolved flow for a named flow.
 *
 * Resolution pass order:
 * 1. `$env` / `$var` resolve per-flow in isolation (no cross-flow context).
 *    `$var` resolves recursively (variables may reference other variables,
 *    `$env`, `$contract`, or `$flow`); cycles are detected via a visiting set.
 * 2. `$flow.X.Y` resolves against pass-1 outputs of sibling flows (so `$env`/`$var`
 *    inside the referenced flow are already resolved when `$flow` reads it).
 * 3. `$contract` resolves last (with `$flow` results available).
 *
 * In practice these passes are interleaved by the resolver: when `$flow.X.Y`
 * is encountered, the sibling flow X's `Flow.Config` block is recursively
 * resolved on demand (with all its own `$env`/`$var`/`$contract` references
 * resolved first), then the deep path is walked. Cycles are detected via a
 * visiting set.
 *
 * @param config - The complete Flow.Json (root multi-flow config)
 * @param flowName - Flow name (auto-selected if only one exists)
 * @param options - Resolution options
 * @returns Resolved {@link Flow} with $var, $env, $contract, and $flow patterns resolved
 * @throws Error if flow selection is required but not specified, or flow not found
 * @throws Error if a `$flow.X.Y` reference forms a cycle
 *
 * @example
 * ```typescript
 * import { getFlowSettings } from '@walkeros/core';
 *
 * const config = JSON.parse(fs.readFileSync('walkeros.config.json', 'utf8'));
 *
 * // Auto-select if only one flow
 * const flow = getFlowSettings(config);
 *
 * // Or specify flow
 * const prodFlow = getFlowSettings(config, 'production');
 * ```
 */
export function getFlowSettings(
  config: Flow.Json,
  flowName?: string,
  options?: ResolveOptions,
): Flow {
  return withFlow(config, flowName, options, (settings, resolveFlow) =>
    resolveFlowSettings(config, settings, options, resolveFlow),
  );
}

/**
 * Get the contract rules as a named flow sees them: `$var`, `$env` and `$flow`
 * resolved with the flow's variables, `extend` and wildcards merged.
 *
 * Selects the flow and throws as {@link getFlowSettings} does.
 *
 * @returns The resolved rules by name, or undefined without a contract
 */
export function getFlowContract(
  config: Flow.Json,
  flowName?: string,
  options?: ResolveOptions & ResolveContractsOptions,
): Record<string, Flow.ContractRule> | undefined {
  return withFlow(config, flowName, options, (settings, resolveFlow) =>
    resolveFlowContract(config, settings, options, resolveFlow),
  );
}

/** Selects a flow and resolves it with access to its sibling flows. */
function withFlow<T>(
  config: Flow.Json,
  flowName: string | undefined,
  options: ResolveOptions | undefined,
  resolve: (settings: Flow, resolveFlow: FlowConfigResolver) => T,
): T {
  // Per-call shared state for cross-flow resolution.
  const resolvedFlowConfigs = new Map<string, unknown>();
  const visiting = new Set<string>();
  const visitOrder: string[] = [];

  /**
   * Recursively resolve a sibling flow's `Flow.Config` block.
   * Used by the resolver when it encounters `$flow.X.Y`.
   * Throws on cycles. Returns undefined if the flow does not exist.
   */
  const resolveFlowConfig: FlowConfigResolver = (targetName): unknown => {
    if (resolvedFlowConfigs.has(targetName)) {
      return resolvedFlowConfigs.get(targetName);
    }

    const targetSettings = config.flows[targetName];
    if (!targetSettings) return undefined;

    if (visiting.has(targetName)) {
      throw new FlowCycleError('FLOW_CYCLE', [...visitOrder, targetName]);
    }

    visiting.add(targetName);
    visitOrder.push(targetName);
    try {
      const vars = mergeVariables(config.variables, targetSettings.variables);
      // Resolve only the public config block: that is what $flow may read.
      const resolved = resolvePatterns(
        targetSettings.config ?? {},
        vars,
        options,
        undefined, // contracts not consulted inside Flow.Config
        resolveFlowConfig,
      );
      resolvedFlowConfigs.set(targetName, resolved);
      return resolved;
    } finally {
      visiting.delete(targetName);
      visitOrder.pop();
    }
  };

  const flowNames = Object.keys(config.flows);

  // Auto-select if only one flow
  if (!flowName) {
    if (flowNames.length === 1) {
      flowName = flowNames[0];
    } else {
      throwError(
        `Multiple flows found (${flowNames.join(', ')}). Please specify a flow.`,
      );
    }
  }

  // Check flow exists
  const settings = config.flows[flowName];
  if (!settings) {
    throwError(
      `Flow "${flowName}" not found. Available: ${flowNames.join(', ')}`,
    );
  }

  // Cycle guard for the top-level flow being resolved as well.
  // Without this, a cycle initiated from the entry flow (a → b → a) would
  // not be detected when control returned to "a".
  visiting.add(flowName);
  visitOrder.push(flowName);

  try {
    return resolve(settings, resolveFlowConfig);
  } finally {
    visiting.delete(flowName);
    visitOrder.pop();
  }
}

/**
 * Resolve one (already cloned) step entry in place: `$var`/`$env`/`$flow`/
 * `$contract` patterns in `config` and `env` are resolved, `docs` fields and
 * undeclared keys are removed, and every other declared field is kept as-is.
 */
function resolveStepEntry(
  step: Flow.Step,
  kind: Flow.StepKind,
  variables: Flow.Variables,
  options: ResolveOptions | undefined,
  resolvedContracts: Record<string, Flow.ContractRule> | undefined,
  resolveFlow: FlowConfigResolver,
): void {
  step.config = resolvePatterns(
    step.config,
    variables,
    options,
    resolvedContracts,
    resolveFlow,
  );
  step.env = resolvePatterns(
    step.env,
    variables,
    options,
    resolvedContracts,
    resolveFlow,
  );
  for (const key of Object.keys(step)) {
    const role = getStepFieldRole(kind, key);
    if (role === undefined || role === 'docs')
      Reflect.deleteProperty(step, key);
  }
}

function resolveFlowContract(
  config: Flow.Json,
  settings: Flow,
  options: (ResolveOptions & ResolveContractsOptions) | undefined,
  resolveFlow: FlowConfigResolver,
): Record<string, Flow.ContractRule> | undefined {
  if (!config.contract) return undefined;
  // References first: a parent or a wildcard merges what they stand for.
  const contract = resolvePatterns(
    config.contract,
    mergeVariables(config.variables, settings.variables),
    options,
    undefined,
    resolveFlow,
  );
  return resolveContracts(contract, options);
}

function resolveFlowSettings(
  config: Flow.Json,
  settings: Flow,
  options: ResolveOptions | undefined,
  resolveFlow: FlowConfigResolver,
): Flow {
  // Deep clone to avoid mutations
  const result = JSON.parse(JSON.stringify(settings)) as Flow;

  const resolvedContracts = resolveFlowContract(
    config,
    settings,
    options,
    resolveFlow,
  );

  // Process the flow's own config block so $flow/$env/$var refs inside
  // it (e.g. settings.url = '$flow.server.url') are resolved.
  if (result.config) {
    const vars = mergeVariables(config.variables, settings.variables);
    result.config = resolvePatterns(
      result.config,
      vars,
      options,
      resolvedContracts,
      resolveFlow,
    );
  }

  // Resolve every step with the variable cascade. Which fields survive
  // resolution is decided by STEP_FIELD_ROLES, never by a hand-written list.
  const resolveSteps = (
    steps: Record<string, Flow.Step> | undefined,
    kind: Flow.StepKind,
  ): void => {
    for (const step of Object.values(steps ?? {})) {
      resolveStepEntry(
        step,
        kind,
        mergeVariables(config.variables, settings.variables, step.variables),
        options,
        resolvedContracts,
        resolveFlow,
      );
    }
  };
  resolveSteps(result.sources, 'Source');
  resolveSteps(result.destinations, 'Destination');
  resolveSteps(result.stores, 'Store');
  resolveSteps(result.transformers, 'Transformer');

  // Process collector config
  if (result.collector) {
    const vars = mergeVariables(config.variables, settings.variables);

    const processedCollector = resolvePatterns(
      result.collector,
      vars,
      options,
      resolvedContracts,
      resolveFlow,
    );
    result.collector = processedCollector as typeof result.collector;
  }

  return result;
}

/**
 * Get the platform of a flow ('web' or 'server').
 *
 * Reads from `flow.config.platform`.
 *
 * @param flow - Resolved flow (output of {@link getFlowSettings})
 * @returns "web" or "server"
 * @throws Error if `config.platform` is missing
 *
 * @example
 * ```typescript
 * import { getPlatform } from '@walkeros/core';
 *
 * const platform = getPlatform(flow);
 * // Returns "web" or "server"
 * ```
 */
export function getPlatform(flow: Flow): 'web' | 'server' {
  const platform = flow.config?.platform;
  if (platform === 'web' || platform === 'server') return platform;
  throwError('Flow must have config.platform set to "web" or "server"');
}
