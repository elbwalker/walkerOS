/**
 * Step-package normalization shared by bundle, setup, validate and the MCP's
 * flow_examples.
 *
 * Pure flow-config logic: which packages do the flow's steps declare, and
 * what is the effective {name, version | path} for each after merging inline
 * step specs with config.bundle.packages pins. Lives in core/ so every
 * command and tool that reads a step's package runs the exact same precedence
 * (a bundle pin always wins; an unversioned bundle entry is filled from the
 * first inline version; conflicting inline versions with no pin throw;
 * local paths become synthetic packageNameToVariable keys).
 */
import type { Flow, Logger } from '@walkeros/core';
import { isNpmPackageName, packageNameToVariable } from '@walkeros/core';
import type { ComponentKind } from './resolve-export-name.js';

/**
 * Type-narrowed accessor for a Flow section. Returns the typed step record
 * (or undefined) — exhaustive switch over the literal-union parameter avoids
 * a generic indexed-access cast.
 *
 * Returns the union of all section types when the caller passes a runtime
 * variable. Call sites that need a specific section type access the field
 * directly (e.g. `flow.sources`).
 */
export type FlowStepRecord =
  | Record<string, Flow.Source>
  | Record<string, Flow.Destination>
  | Record<string, Flow.Transformer>
  | Record<string, Flow.Store>;
export function getFlowSection(
  flow: Flow,
  section: 'sources' | 'destinations' | 'transformers' | 'stores',
): FlowStepRecord | undefined {
  switch (section) {
    case 'sources':
      return flow.sources;
    case 'destinations':
      return flow.destinations;
    case 'transformers':
      return flow.transformers;
    case 'stores':
      return flow.stores;
  }
}

// Own keys only: a key such as `constructor` must never reach Object's members.
function hasOwn(packages: Record<string, Flow.BundlePackage>, key: string) {
  return Object.prototype.hasOwnProperty.call(packages, key);
}

// A normalization error reaches every step of the flow, so a long value is named by its length.
function quoted(value: string, max: number): string {
  return value.length > max ? `(${value.length} characters)` : `"${value}"`;
}

// A pinned version reaches every step of its package, so a long one is refused by its length.
function refuseLongVersion(version: string | undefined, name: string): void {
  // 100 mirrors the length bound of core's VERSION_SPEC (cdn.ts), which refuses the version at fetch.
  if (version !== undefined && version.length > 100)
    throw new Error(
      `Invalid version (${version.length} characters) for ${name}`,
    );
}

// A new record of new objects: applyStepPackages writes only at this depth, the rest stays shared.
function copyEntries<T>(record: Record<string, T>): Record<string, T> {
  return Object.fromEntries(
    Object.entries(record).map(([key, value]) => [
      key,
      typeof value === 'object' && value !== null ? { ...value } : value,
    ]),
  );
}

/** A step package spec that is a local path (`./x`, `../x`, `/abs/x`). */
function isLocalPath(spec: string): boolean {
  return spec.startsWith('.') || spec.startsWith('/');
}

/**
 * Split a step package spec into bare name and optional version suffix.
 * `@walkeros/x@1.2.3` → { name: '@walkeros/x', version: '1.2.3' }.
 * The scope `@` at index 0 is never a separator. A trailing `@` is ignored.
 * Alias/git/file suffixes are not interpreted — the resolver handles or
 * rejects them downstream.
 */
export function parsePackageSpec(spec: string): {
  name: string;
  version?: string;
} {
  const at = spec.lastIndexOf('@');
  if (at <= 0) return { name: spec };
  const version = spec.slice(at + 1);
  return version
    ? { name: spec.slice(0, at), version }
    : { name: spec.slice(0, at) };
}

/**
 * Detects destination packages from flow configuration.
 * Extracts package names from destinations that have explicit 'package' field.
 */
/**
 * Detects packages from a flow config section (sources, destinations, transformers, stores).
 * Extracts package names from steps that have an explicit 'package' field.
 */
export function detectStepPackages(
  flowSettings: Flow,
  section: 'sources' | 'destinations' | 'transformers' | 'stores',
): Set<string> {
  const packages = new Set<string>();
  const steps = getFlowSection(flowSettings, section);

  if (steps) {
    for (const [, stepConfig] of Object.entries(steps)) {
      if (typeof stepConfig !== 'object' || stepConfig === null) continue;
      // Require explicit package field
      if (typeof stepConfig.package === 'string') {
        packages.add(stepConfig.package);
      }
    }
  }

  return packages;
}

/**
 * Collects all package names declared in flow steps.
 * Returns both npm packages and local paths — caller handles routing.
 */
export function collectAllStepPackages(flowSettings: Flow): Set<string> {
  const allPackages = new Set<string>();
  const sections = [
    'sources',
    'destinations',
    'transformers',
    'stores',
  ] as const;

  for (const section of sections) {
    for (const pkg of detectStepPackages(flowSettings, section)) {
      allPackages.add(pkg);
    }
  }

  return allPackages;
}

/**
 * Auto-adds every step-declared package (sources, destinations, transformers,
 * stores) to `packages`, mutating `flowSettings` in place so each step's
 * `package` field points at the key that ends up in `packages`.
 *
 * Local paths (`.` or `/` prefixed) are normalized to a synthetic
 * `packageNameToVariable` key so the regular default-import codegen wires
 * them up automatically.
 *
 * npm specs go through `parsePackageSpec` to split an inline version
 * (`@walkeros/x@1.2.3`) from the bare name. Precedence policy:
 * - An explicit `config.bundle.packages` version always wins; a disagreeing
 *   inline version only warns (bundle pin is authoritative).
 * - An unversioned bundle entry is filled from the first inline version seen
 *   for that bare name, preserving any other fields already on the entry.
 * - Two different inline versions for the same bare name, with no bundle
 *   pin to arbitrate, are ambiguous — throw naming both steps' versions
 *   rather than silently picking one.
 * - Identical inline versions across steps are fine (no-op).
 * Alias/git/file suffixes are not special-cased: `parsePackageSpec` splits on
 * the last `@` and the resolver handles or rejects the rest downstream.
 */
export function applyStepPackages(
  flowSettings: Flow,
  packages: Record<string, Flow.BundlePackage>,
  logger: Logger.Instance,
): void {
  const stepPackages = collectAllStepPackages(flowSettings);
  // Bundle-pinned version per bare name, captured the first time each name is
  // encountered — i.e. before this function's own fill-ins can be mistaken
  // for a real `config.bundle.packages` pin on a later iteration.
  const originalPins = new Map<string, boolean>();
  // Inline version already seen per bare name (with no real bundle pin),
  // used to detect a second, different inline version for the same name.
  const inlineSeen = new Map<string, string>();

  // Steps by their current package, indexed at the first rewrite: a rewrite
  // then visits only the steps it changes, not every step of the flow.
  let byPackage: Map<string, Array<{ package?: string }>> | undefined;
  const rewriteSteps = (from: string, to: string): void => {
    if (!byPackage) {
      byPackage = new Map();
      for (const section of [
        'sources',
        'destinations',
        'transformers',
        'stores',
      ] as const) {
        const steps = getFlowSection(flowSettings, section);
        if (!steps) continue;
        for (const step of Object.values(steps)) {
          if (typeof step.package !== 'string') continue;
          const listed = byPackage.get(step.package);
          if (listed) listed.push(step);
          else byPackage.set(step.package, [step]);
        }
      }
    }
    const moved = byPackage.get(from);
    if (!moved) return;
    byPackage.delete(from);
    const target = byPackage.get(to) ?? [];
    for (const step of moved) {
      step.package = to;
      target.push(step);
    }
    byPackage.set(to, target);
  };

  for (const pkg of stepPackages) {
    if (isLocalPath(pkg)) {
      // Normalize: convert path-based package: to packages section entry.
      // The synthetic key acts as the package name for downstream codegen,
      // so the regular default-import flow wires it up automatically.
      const varName = packageNameToVariable(pkg);
      if (!hasOwn(packages, varName)) {
        packages[varName] = {
          path: pkg,
        };
      }

      // Rewrite all components that reference the raw path to point at the
      // synthetic packages-section key instead.
      rewriteSteps(pkg, varName);
      continue;
    }

    const { name, version } = parsePackageSpec(pkg);
    // The bare name becomes a key of `packages`, a plain object.
    if (!isNpmPackageName(name))
      throw new Error(`Invalid package name ${quoted(pkg, 214)}`);

    if (!originalPins.has(name)) {
      const entry = hasOwn(packages, name) ? packages[name] : undefined;
      refuseLongVersion(entry?.version, name);
      // A `path` entry is a pin too: local paths win at resolution, so the
      // inline versions the steps declare can never be used.
      originalPins.set(
        name,
        entry?.version !== undefined || entry?.path !== undefined,
      );
    }
    const hasBundlePin = originalPins.get(name) === true;

    if (name !== pkg) {
      // Rewrite every step that declared the versioned spec to the bare
      // name, mirroring the local-path rewrite above.
      rewriteSteps(pkg, name);
    }

    if (version && !hasBundlePin) {
      refuseLongVersion(version, name);
      const seen = inlineSeen.get(name);
      if (seen !== undefined && seen !== version) {
        throw new Error(
          `Conflicting inline versions for ${name}: "${seen}" and "${version}" are ` +
            `declared by different steps. Pin one version in config.bundle.packages.`,
        );
      }
      inlineSeen.set(name, version);
    }

    const existing = hasOwn(packages, name) ? packages[name] : undefined;
    if (!existing) {
      packages[name] = version ? { version } : {};
    } else if (version && !existing.path) {
      // A path entry decides on its own; stamping a version onto it would
      // record a version that resolution never consults.
      if (!existing.version) {
        existing.version = version; // fill an unversioned bundle entry
      } else if (existing.version !== version) {
        logger.warn(
          `Package ${name}: config.bundle.packages pins ${existing.version}; ` +
            `a step declares ${version} inline. Using the bundle pin.`,
        );
      }
    }
  }
}

export interface ResolvedStepPackage {
  /** Bare package name after normalization (inline version stripped, local path replaced by synthetic key). */
  packageName: string;
  /** The package as messages and results name it: the bare npm name, or a step's own local path as written. */
  label: string;
  /** Effective bundle entry: version pin and/or local path per bundle precedence. */
  spec: Flow.BundlePackage;
  /** flow.config.bundle.overrides, for transitive pins. */
  overrides: Record<string, string>;
  /** The flow with step.package rewritten to bare names: new step objects over the caller's values, shared by the steps of one resolver and read only; the input flow is never mutated. */
  normalizedFlow: Flow;
}

const KIND_TO_SECTION = {
  source: 'sources',
  transformer: 'transformers',
  destination: 'destinations',
  store: 'stores',
} as const;

/**
 * A resolver for the steps of one flow. It runs the SAME normalization the
 * bundler runs over the whole flow (applyStepPackages) at most once, on a
 * copy of exactly what it writes (each step object and each packages entry)
 * so the caller's flow stays untouched, and resolves every step against it;
 * a normalization error is thrown from every call. The copy comes back as
 * `normalizedFlow`, shared by every step and read only, with `step.package`
 * rewritten to the bare name, which is also what resolveExportName needs to
 * match `bundle.packages[pkg].imports`. Everything below a step (its config,
 * settings, examples) is the caller's own value, never copied.
 */
export function stepPackageResolver(
  flow: Flow,
  logger: Logger.Instance,
): (kind: ComponentKind, id: string) => ResolvedStepPackage {
  let normalized:
    | { normalizedFlow: Flow; packages: Record<string, Flow.BundlePackage> }
    | { error: unknown }
    | undefined;
  const normalize = () => {
    try {
      const normalizedFlow: Flow = { ...flow };
      if (flow.sources) normalizedFlow.sources = copyEntries(flow.sources);
      if (flow.destinations)
        normalizedFlow.destinations = copyEntries(flow.destinations);
      if (flow.transformers)
        normalizedFlow.transformers = copyEntries(flow.transformers);
      if (flow.stores) normalizedFlow.stores = copyEntries(flow.stores);
      const packages = copyEntries(flow.config?.bundle?.packages ?? {});
      applyStepPackages(normalizedFlow, packages, logger);
      return { normalizedFlow, packages };
    } catch (error) {
      return { error };
    }
  };

  return (kind, id) => {
    if (!normalized) normalized = normalize();
    if ('error' in normalized) throw normalized.error;
    const { normalizedFlow, packages } = normalized;

    const bucket = getFlowSection(normalizedFlow, KIND_TO_SECTION[kind]);
    const step = bucket?.[id];
    if (!step) {
      const available = Object.keys(bucket ?? {}).join(', ') || '(none)';
      throw new Error(
        `${kind} "${id}" not found in flow. Available: ${available}`,
      );
    }
    if (typeof step.package !== 'string') {
      throw new Error(
        `${kind}.${id} has no "package" (inline code cannot be set up).`,
      );
    }

    const declared = getFlowSection(flow, KIND_TO_SECTION[kind])?.[id]?.package;
    return {
      packageName: step.package,
      label:
        declared !== undefined && isLocalPath(declared)
          ? declared
          : step.package,
      spec: hasOwn(packages, step.package) ? packages[step.package] : {},
      overrides: normalizedFlow.config?.bundle?.overrides ?? {},
      normalizedFlow,
    };
  };
}

/** Resolve one step's effective package spec (see stepPackageResolver). */
export function resolveStepPackage(
  flow: Flow,
  kind: ComponentKind,
  id: string,
  logger: Logger.Instance,
): ResolvedStepPackage {
  return stepPackageResolver(flow, logger)(kind, id);
}
