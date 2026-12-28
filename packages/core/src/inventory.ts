import type { Flow, Mapping, ValidateEvents } from './types';
import type { NameDigest, ShapeDigest, ShapeType } from './shapes';
import { resolveContracts } from './contract';
import { isArray, isObject, isString } from './is';
import { mappingReads } from './mappingReads';
import {
  isPathSegment,
  SHAPE_SECTIONS,
  SHAPE_TYPES,
  shapeType,
} from './shapes';
import { throwError } from './throwError';

/**
 * - `types-differ`: a seen type the declared type does not allow.
 * - `required-absent`: required, and absent in events that carry its parent.
 * - `undeclared`: seen, and neither a property nor an `additionalProperties`
 *   schema of its parent declares it. Never a section itself (`user`), and a
 *   consent key only where the contract declares `consent`.
 * - `untyped`: declared without a type that can be read.
 * - `integer`: declared `integer`, which a shape cannot tell from `number`.
 * - `overflow`: children of the path went past a bound.
 * - `unjudged`: no schema selects the event.
 */
export type KeyFact =
  | 'types-differ'
  | 'required-absent'
  | 'undeclared'
  | 'untyped'
  | 'integer'
  | 'overflow'
  | 'unjudged';

export interface KeyFacts {
  path: string;
  /** Null when the contract does not declare it, and when `untyped`. */
  declared: ShapeType[] | 'integer' | null;
  /** Whether its parent requires it. */
  required: boolean;
  present: number;
  types: { type: ShapeType; count: number }[];
  overflow: number;
  facts: KeyFact[];
  /** Destinations whose config reads the path, or a parent, of this event. */
  readBy: string[];
}

export interface EventFacts {
  name: string;
  entity: string;
  action: string;
  standing: 'planned-seen' | 'planned-unseen' | 'seen-unplanned';
  /** The contract entry that judges the event; only an exact one plans it. */
  judged: 'exact' | 'wildcard' | 'none';
  /** Whether the contract rule itself, not only the plan, has an exact entry. */
  inContract: boolean;
  seen: number;
  /** Seen events with entries past a bound, or that threw when read. */
  overflow: number;
  /** Destinations that read something of this event no path names, by `$code`. */
  readByCode: string[];
  /** Seen and declared keys; declared ones nobody sent with `present: 0`. */
  keys: KeyFacts[];
}

export interface InventoryFacts {
  /** Events without a usable name, or past the bound of names. */
  overflow: number;
  events: EventFacts[];
}

type Schema = Record<string, unknown>;
type DeclaredType = ShapeType | 'integer';
/** What each destination reads of one event. */
type Reads = Record<string, ReturnType<typeof mappingReads>>;

// Plain literals, so a bundle that does not use them drops them.
const DECLARED_TYPES = [
  'string',
  'number',
  'integer',
  'boolean',
  'null',
  'object',
  'array',
] as const satisfies ReadonlyArray<DeclaredType>;
const ANNOTATIONS = ['title', 'description', 'examples'] as const;
const EITHER = ['anyOf', 'oneOf'] as const;
const COMBINED = ['allOf', 'anyOf', 'oneOf'] as const;
/**
 * Keywords that may declare a key where only a validator can tell. A pattern is
 * never run on a key: one of a contract can take forever.
 */
const UNREAD = ['$ref', 'if', 'patternProperties'] as const;

/** Never an inherited member: names and keys are what a page sent. */
function own<T>(record: Record<string, T> | undefined, key: string) {
  return record && Object.prototype.hasOwnProperty.call(record, key)
    ? record[key]
    : undefined;
}

/** A boolean schema, or anything else that is no object, declares nothing. */
function asSchema(value: unknown): Schema {
  return isObject(value) ? value : {};
}

function branches(schema: Schema, keyword: string): Schema[] {
  const list = schema[keyword];
  return isArray(list) ? list.map(asSchema) : [];
}

function requiredOf(schema: Schema): string[] {
  return isArray(schema.required) ? schema.required.filter(isString) : [];
}

function wordsOf({ type }: Schema): unknown[] {
  return isArray(type) ? type : [type];
}

/** The schemas of an array typed by position, and of the items after them. */
function positionsOf(schema: Schema): Schema[] | undefined {
  const { prefixItems, items, additionalItems } = schema;
  const positions = isArray(prefixItems) ? prefixItems : items;
  if (!isArray(positions)) return undefined;
  const rest = positions === items ? additionalItems : items;
  return [...positions, ...(rest ? [rest] : [])].map(asSchema);
}

function hasPositions(schema: Schema): boolean {
  return (
    !!positionsOf(schema) ||
    COMBINED.some((keyword) => branches(schema, keyword).some(hasPositions))
  );
}

/**
 * What a schema declares for a child key, `*` for the items of an array;
 * undefined when it declares nothing. A key without a property of its own
 * takes an `additionalProperties` schema. `contains` types one item only, so its
 * keys are declared without a type, unless `isContained` asks for that item.
 */
function childOf(
  schema: Schema,
  key: string,
  isContained = false,
): Schema | undefined {
  const parts: Schema[] = [];
  const property = own(asSchema(schema.properties), key);

  if (key === '*') {
    const positions = positionsOf(schema);
    if (positions) parts.push({ anyOf: positions });
    else if (schema.items !== undefined) parts.push(asSchema(schema.items));
    const { contains } = schema;
    if (contains !== undefined)
      parts.push(
        isContained ? asSchema(contains) : { anyOf: [asSchema(contains), {}] },
      );
    if (!parts.length && wordsOf(schema).includes('array')) parts.push({});
  } else if (property !== undefined) {
    parts.push(asSchema(property));
  } else if (
    isObject(schema.additionalProperties) &&
    schema.patternProperties === undefined
  ) {
    parts.push(schema.additionalProperties);
  } else if (requiredOf(schema).includes(key)) {
    parts.push({});
  }

  for (const branch of branches(schema, 'allOf')) {
    const child = childOf(branch, key, isContained);
    if (child) parts.push(child);
  }
  for (const keyword of EITHER) {
    const children = branches(schema, keyword).map((branch) =>
      childOf(branch, key, isContained),
    );
    if (children.some((child) => child))
      parts.push({ anyOf: children.map(asSchema) });
  }

  if (parts.length > 1) return { allOf: parts };
  if (parts.length === 1) return parts[0];
  return UNREAD.some((keyword) => keyword in schema) ? { $ref: '' } : undefined;
}

function isRequired(schema: Schema, key: string): boolean {
  return (
    requiredOf(schema).includes(key) ||
    branches(schema, 'allOf').some((branch) => isRequired(branch, key)) ||
    EITHER.some((keyword) => {
      const list = branches(schema, keyword);
      return list.length > 0 && list.every((item) => isRequired(item, key));
    })
  );
}

function allows(types: DeclaredType[], type: DeclaredType): boolean {
  return (
    types.includes(type) || (type === 'integer' && types.includes('number'))
  );
}

/** The types a schema allows; undefined when it declares none. */
function typesOf(schema: Schema): DeclaredType[] | undefined {
  const words = wordsOf(schema);
  const named = DECLARED_TYPES.filter((type) => words.includes(type));
  const typesIn = (values: unknown[]) => {
    const types = values.map(shapeType);
    return SHAPE_TYPES.filter((type) => types.includes(type));
  };
  const sets: (DeclaredType[] | undefined)[] = [
    named.length ? named : undefined,
    isArray(schema.enum) ? typesIn(schema.enum) : undefined,
    'const' in schema ? typesIn([schema.const]) : undefined,
    ...branches(schema, 'allOf').map(typesOf),
    ...EITHER.map((keyword) => {
      const list = branches(schema, keyword).map(typesOf);
      if (!list.length || list.some((types) => !types)) return undefined;
      return DECLARED_TYPES.filter((type) =>
        list.some((types) => types?.includes(type)),
      );
    }),
  ];
  return sets.reduce<DeclaredType[] | undefined>((all, types) => {
    if (!all || !types) return all ?? types;
    return DECLARED_TYPES.filter(
      (type) =>
        (all.includes(type) && allows(types, type)) ||
        (types.includes(type) && allows(all, type)),
    );
  }, undefined);
}

/** The declared types as a shape knows them. */
function shapesOf(types: DeclaredType[]): ShapeType[] {
  return SHAPE_TYPES.filter(
    (type) =>
      types.includes(type) || (type === 'number' && types.includes('integer')),
  );
}

/** The keys a schema names that a path can carry. */
function keysOf(schema: Schema): string[] {
  const hasItems =
    schema.items !== undefined ||
    schema.contains !== undefined ||
    isArray(schema.prefixItems);
  return [
    ...new Set([
      ...Object.keys(asSchema(schema.properties)).filter(isPathSegment),
      ...requiredOf(schema).filter(isPathSegment),
      ...(hasItems ? ['*'] : []),
      ...COMBINED.flatMap((keyword) =>
        branches(schema, keyword).flatMap(keysOf),
      ),
    ]),
  ];
}

/** The observable paths a schema declares, or only those it requires. */
function pathsOf(
  schema: Schema,
  isOnlyRequired: boolean,
  parent?: string,
): string[] {
  const keys = parent
    ? keysOf(schema)
    : SHAPE_SECTIONS.filter((section) => keysOf(schema).includes(section));
  return keys.flatMap((key) => {
    const path = parent ? `${parent}.${key}` : key;
    const isListed = !isOnlyRequired || isRequired(schema, key);
    return [
      ...(isListed ? [path] : []),
      ...pathsOf(asSchema(childOf(schema, key)), isOnlyRequired, path),
    ];
  });
}

/**
 * Selects the entity-action schema with the documented wildcard fallback:
 * entity.action → entity.* → *.action → *.*.
 */
export function selectEventSchema(
  events: ValidateEvents,
  entity: string,
  action: string,
): Record<string, unknown> | undefined {
  return (
    events[entity]?.[action] ??
    events[entity]?.['*'] ??
    events['*']?.[action] ??
    events['*']?.['*']
  );
}

/** The whole-event `schema` of a rule applies beside the selected entry. */
function withWhole(
  selected: Schema | undefined,
  whole: Schema | undefined,
): Schema | undefined {
  // No schema either: an event named like an inherited member.
  if (!isObject(selected)) return undefined;
  return whole ? { allOf: [selected, whole] } : selected;
}

function hasEntry(
  events: ValidateEvents,
  entity: string,
  action: string,
): boolean {
  return (
    entity !== '*' &&
    action !== '*' &&
    own(own(events, entity), action) !== undefined
  );
}

function splitName(name: string): [entity: string, action: string] {
  const [entity = '', action = ''] = name.split(' ');
  return [entity, action];
}

/** Whether a read takes the key or a parent; an index names an array item. */
function covers(read: string, segments: string[]): boolean {
  return read
    .split('.')
    .every(
      (part, index) =>
        part === segments[index] ||
        (segments[index] === '*' && /^\d+$/.test(part)),
    );
}

function compareKey(
  path: string,
  schema: Schema | undefined,
  shape: NameDigest | undefined,
  reads: Reads,
): KeyFacts {
  const segments = path.split('.');
  const key = segments[segments.length - 1];
  const above = segments.slice(0, -1);
  const parentSchema = above.reduce<Schema | undefined>(
    (at, segment) => at && childOf(at, segment),
    schema,
  );
  const declaration = parentSchema && childOf(parentSchema, key);
  const words = declaration && typesOf(declaration);
  const allowed = words ? shapesOf(words) : null;
  const isInteger = words?.includes('integer') && !words.includes('number');
  const required = !!parentSchema && isRequired(parentSchema, key);

  const at = shape?.paths[path];
  const parent = shape?.paths[above.join('.')];
  const present = at?.present ?? 0;
  const overflow = at?.overflow ?? 0;
  const types = SHAPE_TYPES.flatMap((type) => {
    const count = at?.types[type];
    return count ? [{ type, count }] : [];
  });

  const parents = (above.length ? parent?.types.object : shape?.events) ?? 0;
  // Any event with overflow may have carried the key.
  const carried = present + (parent?.overflow ?? 0) + (shape?.overflow ?? 0);

  const facts: KeyFact[] = [];
  if (allowed && types.some(({ type }) => !allowed.includes(type)))
    facts.push('types-differ');
  if (required && carried < parents) facts.push('required-absent');
  // The collector gives every event its sections, and a page its consent.
  const isGiven =
    !above.length ||
    (segments[0] === 'consent' && !!schema && !childOf(schema, 'consent'));
  if (schema && !declaration && !isGiven) facts.push('undeclared');
  if (declaration && !allowed) facts.push('untyped');
  if (isInteger) facts.push('integer');
  if (overflow) facts.push('overflow');
  if (!schema) facts.push('unjudged');

  return {
    path,
    declared: isInteger && words?.length === 1 ? 'integer' : allowed,
    required,
    present,
    types,
    overflow,
    facts,
    readBy: Object.keys(reads).filter((name) =>
      reads[name].paths.some((read) => covers(read, segments)),
    ),
  };
}

/**
 * Sets what was observed beside what the contract rule and the plan declare.
 * Facts only: nothing is scored, and no threshold decides. `rule` and `plan`
 * are resolved rules (`resolveContracts`); the plan is merged under the rule.
 */
export function compareInventory(
  {
    rule,
    plan,
    destinations = {},
  }: {
    rule?: Flow.ContractRule;
    plan?: Flow.ContractRule;
    destinations?: Record<string, Parameters<typeof mappingReads>[0]>;
  },
  shapes: ShapeDigest,
): InventoryFacts {
  if (rule?.extend || plan?.extend)
    throwError('compareInventory needs rules that resolveContracts resolved');
  const { events = {}, schema: whole } = resolveContracts({
    plan: { ...plan },
    rule: { ...rule, extend: 'plan' },
  }).rule;

  const planned = Object.entries(events).flatMap(([entity, actions]) =>
    Object.keys(actions)
      .filter((action) => hasEntry(events, entity, action))
      .map((action) => `${entity} ${action}`),
  );
  const names = new Set([...Object.keys(shapes.names), ...planned]);

  return {
    overflow: shapes.overflow,
    events: [...names].sort().map((name) => {
      const [entity, action] = splitName(name);
      const shape = own(shapes.names, name);
      const selected = selectEventSchema(events, entity, action);
      const schema = withWhole(selected, whole);
      const isPlanned = hasEntry(events, entity, action);
      const paths = new Set([
        ...Object.keys(shape?.paths ?? {}),
        ...pathsOf(asSchema(selected), false),
        ...(schema ? pathsOf(asSchema(whole), true) : []),
      ]);
      const reads: Reads = Object.fromEntries(
        Object.entries(destinations).map(([id, config]) => [
          id,
          mappingReads(config, name),
        ]),
      );
      return {
        name,
        entity,
        action,
        standing: !shape
          ? 'planned-unseen'
          : isPlanned
            ? 'planned-seen'
            : 'seen-unplanned',
        judged: isPlanned ? 'exact' : schema ? 'wildcard' : 'none',
        inContract: hasEntry(rule?.events ?? {}, entity, action),
        seen: shape?.events ?? 0,
        overflow: shape?.overflow ?? 0,
        readByCode: Object.keys(reads).filter((id) => reads[id].unknown > 0),
        keys: [...paths]
          .sort()
          .map((path) => compareKey(path, schema, shape, reads)),
      };
    }),
  };
}

function annotationsOf(schema: unknown): Schema {
  const annotated = asSchema(schema);
  return Object.fromEntries(
    ANNOTATIONS.filter((key) => annotated[key] !== undefined).map((key) => [
      key,
      annotated[key],
    ]),
  );
}

/** A copy of `schema` with `type` set at the path; other keywords stay. */
function withType(
  schema: Schema,
  [key, ...rest]: string[],
  type: DeclaredType[],
  annotations: Schema,
): Schema {
  if (key === undefined)
    return {
      ...annotations,
      ...schema,
      type: type.length === 1 ? type[0] : type,
    };
  if (key === '*')
    return {
      ...schema,
      items: withType(asSchema(schema.items), rest, type, annotations),
    };
  const properties = asSchema(schema.properties);
  const child = asSchema(own(properties, key));
  return {
    ...schema,
    properties: {
      ...properties,
      [key]: withType(child, rest, type, annotations),
    },
  };
}

/** What a raw contract holds for the event, wildcards and parents included. */
function layersOf(
  contract: Flow.Contract,
  ruleName: string,
  entity: string,
  action: string,
): unknown[] {
  const rule = own(contract, ruleName);
  if (!rule) return [];
  return [
    rule.schema,
    ...[entity, '*'].flatMap((e) =>
      [action, '*'].map((a) => own(own(rule.events, e), a)),
    ),
    ...(rule.extend ? layersOf(contract, rule.extend, entity, action) : []),
  ];
}

/**
 * The first reference, such as `$var.idSchema`, that stands for a schema on
 * the way to a key, or for its type. What it declares is not in the contract.
 */
function referenceIn(schema: unknown, segments: string[]): string | undefined {
  if (isString(schema)) return schema;
  if (!isObject(schema)) return undefined;
  const [key, ...rest] = segments;
  const { properties, additionalProperties, items, prefixItems, contains } =
    schema;
  const next =
    key === undefined
      ? wordsOf(schema).filter((word) => isString(word) && word.startsWith('$'))
      : key === '*'
        ? [items, prefixItems, contains]
        : isString(properties)
          ? [properties]
          : [own(asSchema(properties), key) ?? additionalProperties];
  return [
    ...next.map((child) => referenceIn(child, rest)),
    ...COMBINED.flatMap((keyword) => schema[keyword]).map((branch) =>
      referenceIn(branch, segments),
    ),
  ].find(isString);
}

/**
 * The contract's own rule `ruleName` with the picked keys, each with the set of
 * types it was seen with, as `compareInventory` gives them. Never sets
 * `required`, and keeps a declared `integer` where `number` was seen. Titles,
 * descriptions and examples come from the entry of the same event in
 * `annotationsFrom`, where the rule has none of its own.
 *
 * Throws on a pick without a seen type, on the items of an array typed by
 * position, where a reference such as `$var.idSchema` stands on the way to the
 * key, and where another part of the contract excludes a seen type, since no
 * such event would pass. What the rule inherits counts as declared, and only
 * its own part is returned, its references as they are.
 */
export function mergeObservedKeys(
  contract: Flow.Contract,
  ruleName: string,
  picks: readonly {
    name: string;
    keys: readonly Pick<KeyFacts, 'path' | 'types'>[];
  }[],
  annotationsFrom?: Flow.ContractRule,
): Flow.ContractRule {
  return picks.reduce<Flow.ContractRule>(
    (merged, { name, keys }) => {
      const refuse = (what: string, why: string) =>
        throwError(`Cannot merge ${what} into the contract: ${why}`);

      const [entity, action] = splitName(name);
      if (!entity || !action || entity === '*' || action === '*')
        return refuse(`"${name}"`, 'it is no "entity action" name');

      const withEntry = (entry: Schema): Flow.ContractRule => ({
        ...merged,
        events: {
          ...merged.events,
          [entity]: { ...own(merged.events, entity), [action]: entry },
        },
      });
      // What the whole contract says of the event with this entry in the rule.
      const judge = (entry: Schema): Schema => {
        const { events = {}, schema } = resolveContracts({
          ...contract,
          [ruleName]: withEntry(entry),
        })[ruleName];
        return asSchema(
          withWhole(selectEventSchema(events, entity, action), schema),
        );
      };

      const entry = asSchema(own(own(merged.events, entity), action));
      const declared = judge(entry);
      const layers = layersOf(contract, ruleName, entity, action);
      const source = asSchema(
        own(own(annotationsFrom?.events, entity), action),
      );
      const picked = keys.map(({ path, types }) => ({
        what: `"${path}" of "${name}"`,
        segments: path.split('.'),
        seen: SHAPE_TYPES.filter((type) =>
          types.some((observed) => observed.type === type),
        ),
      }));

      const next = picked.reduce<Schema>(
        (schema, { what, segments, seen }) => {
          if (!seen.length) return refuse(what, 'no type of it was observed');
          if (
            !segments.every(Boolean) ||
            !SHAPE_SECTIONS.some((section) => section === segments[0])
          )
            return refuse(what, 'it is no path of an event');
          const reference = layers
            .map((layer) => referenceIn(layer, segments))
            .find(isString);
          if (reference)
            return refuse(
              what,
              `the reference "${reference}" is on its way, edit what it refers to`,
            );

          let declaration = declared;
          let annotated = source;
          for (const segment of segments) {
            if (segment === '*' && hasPositions(declaration))
              return refuse(what, 'the array types its items by position');
            declaration = asSchema(childOf(declaration, segment));
            annotated = asSchema(childOf(annotated, segment));
          }
          const words = typesOf(declaration);
          const isInteger =
            words?.includes('integer') && !words.includes('number');

          return withType(
            schema,
            segments,
            seen.map((type) =>
              type === 'number' && isInteger ? 'integer' : type,
            ),
            annotationsOf(annotated),
          );
        },
        { ...annotationsOf(source), ...entry },
      );

      const written = judge(next);
      for (const { what, segments, seen } of picked) {
        const typesAt = (isContained: boolean) =>
          typesOf(
            segments.reduce(
              (at, segment) => asSchema(childOf(at, segment, isContained)),
              written,
            ),
          );
        const words = typesAt(false);
        if (
          (words && !seen.every((type) => shapesOf(words).includes(type))) ||
          typesAt(true)?.length === 0
        )
          return refuse(
            what,
            'another part of the contract allows other types only',
          );
      }
      return withEntry(next);
    },
    own(contract, ruleName) ?? {},
  );
}
