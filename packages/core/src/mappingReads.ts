import type { Mapping } from './types';
import { isArray, isObject, isString } from './is';
import { getMappingCandidates } from './mapping';
import { VALUE_KEYS, VALUE_PRODUCERS } from './mappingValue';
import { SHAPE_SECTIONS } from './shapes';

/** The parts of an event each `include` word flattens. */
const INCLUDED: Record<string, string[]> = {
  data: ['data'],
  globals: ['globals'],
  context: ['context'],
  user: ['user'],
  source: ['source'],
  event: ['entity', 'action', 'id', 'timestamp', 'name', 'trigger', 'timing'],
};

function includedPaths(include: string[]): string[] {
  return Object.entries(INCLUDED).flatMap(([word, parts]) =>
    include.includes(word) || include.includes('all') ? parts : [],
  );
}

/**
 * What the collector makes a value of: the first producer set, or without one
 * the whole `base` it is resolved against. Undefined where it reads nothing.
 */
function producerOf(
  config: Record<string, unknown>,
): (typeof VALUE_PRODUCERS)[number] | 'base' | undefined {
  if (!VALUE_KEYS.some((key) => key in config)) return undefined;
  return (
    VALUE_PRODUCERS.find((key) => config[key]) ??
    (config.value === undefined ? 'base' : undefined)
  );
}

/**
 * The rules that can apply to an event name, in the order they are tried, each
 * condition taken as open. `undefined` stands for no rule, where the last
 * candidate can still fall through.
 */
function reachableRules(
  mapping: Mapping.Rules | undefined,
  name: string,
): Array<Mapping.Rule | undefined> {
  const reachable: Array<Mapping.Rule | undefined> = [];
  for (const { rules } of getMappingCandidates(name, mapping)) {
    for (const rule of isArray<Mapping.Rule>(rules) ? rules : [rules]) {
      if (!isObject(rule)) continue;
      reachable.push(rule);
      if (!rule.condition) return reachable;
    }
  }
  return [...reachable, undefined];
}

/**
 * The event paths a step's config reads of the events with this name, `*` for
 * the items of a list, and how many reads cannot be named: `fn`, `$code` and
 * other `$` references, and paths below the items of a list no path names. A
 * path stands for the whole value there, every key below it included.
 * Conditions and consent are not counted.
 */
export function mappingReads(
  config: Pick<Mapping.Config, 'mapping' | 'data' | 'policy' | 'include'>,
  name: string,
): { paths: string[]; unknown: number } {
  const paths = new Set<string>();
  let unknown = 0;

  const resolve = (path: string, bases: string[]): string[] => {
    if (path.includes('$') || !bases.length) {
      unknown++;
      return [];
    }
    return bases.map((base) => (base ? `${base}.${path}` : path));
  };

  // The paths of the items a loop goes through; none when they have no name.
  const itemsOf = (scope: unknown, bases: string[]): string[] => {
    if (isArray(scope)) return scope.flatMap((item) => itemsOf(item, bases));
    const config: unknown = isString(scope) ? { key: scope } : scope;
    const producer = isObject(config) ? producerOf(config) : undefined;
    if (!isObject(config) || !producer) return [];
    if (producer !== 'key' || !isString(config.key)) {
      unknown++;
      return [];
    }
    const found = resolve(config.key, bases);
    // `getByPath` already gives a list for a path with a `*`.
    return config.key.split('.').includes('*')
      ? found
      : found.map((path) => `${path}.*`);
  };

  const read = (value: unknown, bases: string[]): void => {
    if (isArray(value)) return value.forEach((item) => read(item, bases));
    const config: unknown = isString(value) ? { key: value } : value;
    if (!isObject(config)) return;

    const { key, map, set, loop } = config;
    const producer = producerOf(config);
    if (producer === 'base') {
      for (const base of bases)
        (base ? [base] : SHAPE_SECTIONS).forEach((path) => paths.add(path));
    } else if (producer === 'key' && isString(key)) {
      resolve(key, bases).forEach((path) => paths.add(path));
    } else if (producer === 'map' && isObject(map)) {
      read(Object.values(map), bases);
    } else if (producer === 'set' && isArray(set)) {
      read(set, bases);
    } else if (producer === 'loop' && isArray(loop)) {
      const [scope, item] = loop;
      read(item, scope === 'this' ? bases : itemsOf(scope, bases));
    } else if (producer) {
      unknown++;
    }
  };

  const applied = reachableRules(config.mapping, name).filter(
    (rule) => !rule?.ignore,
  );
  if (!applied.length) return { paths: [], unknown };

  for (const layer of [config, ...applied]) {
    if (layer?.data) read(layer.data, ['']);
    if (isObject(layer?.policy)) read(Object.values(layer.policy), ['']);
  }
  // A rule's `include` replaces the config's.
  for (const rule of applied)
    includedPaths(rule?.include ?? config.include ?? []).forEach((path) =>
      paths.add(path),
    );

  return { paths: [...paths], unknown };
}
