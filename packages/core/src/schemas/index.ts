/**
 * walkerOS Core Schemas
 *
 * Zod schemas for runtime validation and JSON Schema generation.
 * These schemas mirror TypeScript types in packages/core/src/types/
 * and are used for:
 * - Runtime validation at system boundaries (MCP tools, APIs, CLI)
 * - JSON Schema generation for Explorer UI (RJSF)
 * - Documentation and type metadata
 *
 * Note: TypeScript types remain the source of truth for development.
 * Schemas are for runtime validation and tooling support.
 *
 * Organization: Schema files mirror type files
 * - types/walkeros.ts → schemas/walkeros.ts
 * - types/mapping.ts → schemas/mapping.ts
 * - types/destination.ts → schemas/destination.ts
 * - types/collector.ts → schemas/collector.ts
 * - types/source.ts → schemas/source.ts
 * - types/flow.ts → schemas/flow.ts
 * - types/storage.ts + types/handler.ts → schemas/utilities.ts
 *
 * Import strategy:
 * Due to overlapping schema names across domains (ConfigSchema, InstanceSchema, etc.),
 * schemas are organized into namespaces. Import either:
 * 1. From namespaces: import { WalkerOSSchemas, MappingSchemas } from '@walkeros/core/dev'
 * 2. Direct from files: import { EventSchema } from '@walkeros/core/schemas/walkeros'
 */

// ========================================
// Primitives & Patterns (DRY building blocks)
// ========================================

export * from './primitives';
export * from './patterns';

// ========================================
// Namespace Exports (prevents name collisions)
// ========================================

import * as WalkerOSSchemas from './walkeros';
import * as MappingSchemas from './mapping';
import * as DestinationSchemas from './destination';
import * as CollectorSchemas from './collector';
import * as SourceSchemas from './source';
import * as TransformerSchemas from './transformer';
import * as StoreSchemas from './store';
import * as FlowSchemas from './flow';
import * as VendorSchemas from './vendor';
import * as UtilitySchemas from './utilities';

export {
  WalkerOSSchemas,
  MappingSchemas,
  DestinationSchemas,
  CollectorSchemas,
  SourceSchemas,
  TransformerSchemas,
  StoreSchemas,
  FlowSchemas,
  UtilitySchemas,
  VendorSchemas,
};

// Cache schemas (used by flow schemas for caching)
import * as CacheSchemas from './cache';
export { CacheSchemas };
export {
  EventCacheSchema,
  EventCacheRuleSchema,
  StoreCacheSchema,
  StoreCacheRuleSchema,
  // Deprecated aliases: remove once external callers migrate.
  CacheSchema,
  CacheRuleSchema,
} from './cache';

// State schema (declarative store get/set on a step)
export { StateSchema } from './state';

// Matcher schemas (used by flow schemas for routing)
import * as MatcherSchemas from './matcher';
export { MatcherSchemas };
export { MatchExpressionSchema, RouteSchema } from './matcher';

// Hint schemas (direct export - flat record, no namespace needed)
export { CodeSchema, HintSchema, HintsSchema } from './hint';
export { ClickIdEntrySchema } from './marketing';

// Logger schemas (shared config used by destination/source/transformer/store/collector)
export { LoggerConfigSchema, LoggerHandlerSchema } from './logger';

// Credentials schema (reusable strict shape for packages with service accounts)
export {
  CredentialsSchema,
  ServiceAccountSchema,
  credentialsJsonSchema,
} from './credentials';

// Hash settings schema (doNotHash of destinations that hash user data keys)
export { createHashSettingsSchema } from './hash';

// Secure endpoint (an endpoint setting that receives a credential)
export { SECURE_URL, isSecureUrl } from '../secureUrl';
export { SecureUrlSchema } from './endpoint';

// ========================================
// Direct Exports (commonly used schemas)
// ========================================

// Export commonly used schemas from WalkerOS namespace directly
export {
  EventSchema,
  PartialEventSchema,
  DeepPartialEventSchema,
  PropertiesSchema,
  OrderedPropertiesSchema,
  UserSchema,
  EntitySchema,
  EntitiesSchema,
  ConsentSchema,
  SourceTypeSchema,
  SourceSchema,
  PropertySchema,
  PropertyTypeSchema,
  // JSON Schemas
  eventJsonSchema,
  partialEventJsonSchema,
  userJsonSchema,
  propertiesJsonSchema,
  orderedPropertiesJsonSchema,
  entityJsonSchema,
  sourceTypeJsonSchema,
  consentJsonSchema,
} from './walkeros';

// Export commonly used schemas from Mapping namespace directly
export {
  ValueSchema,
  ValuesSchema,
  ValueConfigSchema,
  LoopSchema,
  SetSchema,
  MapSchema,
  PolicySchema,
  RuleSchema,
  RulesSchema,
  ResultSchema as MappingResultSchema, // Alias to avoid conflict with Destination.ResultSchema
  // JSON Schemas
  valueJsonSchema,
  valueConfigJsonSchema,
  loopJsonSchema,
  setJsonSchema,
  mapJsonSchema,
  policyJsonSchema,
  ruleJsonSchema,
  rulesJsonSchema,
} from './mapping';

// Export commonly used schemas from Flow namespace directly
export {
  JsonSchema as FlowJsonSchema,
  FlowSchema,
  ConfigSchema as FlowConfigSchema,
  ContractSchema,
  ContractActionsSchema,
  ContractSchemaEntry,
  ContractRuleSchema,
  ValidateEventsSchema,
  SourceSchema as FlowSourceSchema,
  DestinationSchema as FlowDestinationSchema,
  StoreSchema as FlowStoreSchema,
  TransformerSchema as FlowTransformerSchema,
  CodeSchema as FlowCodeSchema,
  BundleSchema as FlowBundleSchema,
  BundlePackageSchema as FlowBundlePackageSchema,
  parseConfig,
  safeParseConfig,
  parseFlow,
  safeParseFlow,
  // JSON Schemas
  configJsonSchema,
  flowJsonSchema,
  flowConfigJsonSchema,
  sourceJsonSchema,
  destinationJsonSchema,
  storeJsonSchema,
  transformerJsonSchema,
  contractRuleJsonSchema,
  contractJsonSchema,
  validateEventsJsonSchema,
} from './flow';

// Validation
export type { ValidationIssue, ValidationResult } from './validate';
export type { IntelliSenseContext, PackageInfo } from './intellisense';
export { validateFlowConfig } from './validate-flow-config';

// ========================================
// Schema Builder - DRY utility for destinations
// ========================================

/**
 * Schema Builder - DRY utility for destinations
 *
 * Destinations can use these utilities to create JSON Schemas WITHOUT
 * needing Zod as a dependency. The core package handles all schema logic.
 *
 * This follows the DRY principle - write once in core, use everywhere.
 */
export * from './schema-builder';

/**
 * Re-export Zod for destinations
 *
 * Destinations can import Zod from @walkeros/core instead of adding
 * their own dependency. This ensures version consistency and reduces
 * duplicate dependencies in the monorepo.
 *
 * Usage in destinations:
 * import { z, zodToSchema } from '@walkeros/core/dev';
 */
export { z } from './validation';

import type { zod } from './validation';
import { z } from './validation';

/**
 * JSONSchema type for JSON Schema Draft 7 objects
 *
 * Represents a JSON Schema object as returned by Zod's toJSONSchema().
 * Uses Record<string, unknown> as JSON Schema structure is dynamic.
 */
export type JSONSchema = Record<string, unknown>;

/**
 * Utility to convert Zod schema to JSON Schema with consistent defaults
 *
 * This wrapper ensures all destinations use the same JSON Schema configuration:
 * - target: 'draft-7' (JSON Schema Draft 7 format)
 *
 * Usage in destinations:
 * import { zodToSchema } from '@walkeros/core/dev';
 * export const settings = zodToSchema(SettingsSchema);
 *
 * @param schema - Zod schema to convert
 * @returns JSON Schema Draft 7 object
 */
export function zodToSchema(schema: zod.ZodTypeAny): JSONSchema {
  const json = z.toJSONSchema(schema, {
    target: 'draft-7',
  }) as JSONSchema;
  normalizeGeneratedSchema(json);
  return json;
}

// Post-process the generated JSON Schema so it documents real usage:
//
// 1. Title: give every inline nested object a `title` derived from its property
//    key when it has none. Anonymous nested objects (sub-settings like `ga4`,
//    `ads`) would otherwise render as a bare "object". An explicit title from
//    `.meta({ title })` always wins and is never overwritten.
//
// 2. Required: drop any field that carries a `default` from its object's
//    `required` list. Zod marks default-ed fields as required because the
//    output type always has them, but a caller may omit them, so they are not
//    required from a documentation standpoint.
function normalizeGeneratedSchema(node: JSONSchema): void {
  const properties = node.properties as Record<string, JSONSchema> | undefined;
  if (!properties || typeof properties !== 'object') return;

  if (Array.isArray(node.required)) {
    node.required = (node.required as string[]).filter((name) => {
      const child = properties[name];
      return !(child && typeof child === 'object' && 'default' in child);
    });
  }

  for (const [key, child] of Object.entries(properties)) {
    if (!child || typeof child !== 'object') continue;
    if (
      child.type === 'object' &&
      child.properties &&
      typeof child.title !== 'string'
    ) {
      child.title = key;
    }
    normalizeGeneratedSchema(child);
  }
}
