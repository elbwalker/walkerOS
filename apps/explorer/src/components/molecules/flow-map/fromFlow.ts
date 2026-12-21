import type { Flow, Matcher, Transformer } from '@walkeros/core';
import { getRouteGraph, isObject } from '@walkeros/core';
import type {
  FlowMapProps,
  FlowMarker,
  FlowMarkerPosition,
  FlowStageConfig,
  FlowTransformerConfig,
} from './FlowMap';

/** Where a needed step comes from: the page it links to and that page's name. */
export interface FlowProvider {
  label: string;
  href?: string;
}

export interface FlowMapOptions {
  /**
   * JSON Pointers of what this flow adds. A step at or under one is
   * highlighted; a pointer to a chain (`.../next`, `.../before`) highlights
   * no step, since the chain is drawn by its own steps and markers.
   */
  highlight?: string[];
  /** Needed steps by JSON Pointer: drawn plain as "already in your flow", linked to `href`. */
  from?: Record<string, FlowProvider>;
}

export interface ProofCell {
  step: string;
  /** A destination's `sent` or `not sent`, a source's `captured` or `not captured`, a transformer's changed leaves, `dropped` or `unchanged`. */
  status: string;
  description: string;
  example: Flow.StepExample;
}

/** One event through the flow: every step's example of that name, in flow order. */
export interface ProofRow {
  exampleName: string;
  title: string;
  /** The event in: its name, its `data` and the entities `nested` in it. */
  event: { name: string; data?: unknown; nested?: unknown[] };
  /** The one leaf, besides `id`, this event's `in` differs in from the sibling a step sends. */
  differsIn?: string;
  /** A variation's own settings. */
  settings?: Record<string, unknown>;
  /** A variation's own step config. */
  config?: Record<string, unknown>;
  cells: ProofCell[];
}

type Kind = 'sources' | 'transformers' | 'destinations';

type Chained = { next?: Transformer.Route; before?: Transformer.Route };

const VERBS: Record<Matcher.MatchOperator, [string, string]> = {
  eq: ['is', 'is not'],
  contains: ['contains', 'does not contain'],
  prefix: ['starts with', 'does not start with'],
  suffix: ['ends with', 'does not end with'],
  regex: ['matches', 'does not match'],
  gt: ['is greater than', 'is not greater than'],
  lt: ['is less than', 'is not less than'],
  exists: ['exists', 'does not exist'],
};

function matchWords(match: Matcher.MatchExpression): string {
  if ('and' in match) return match.and.map(matchWords).join(' and ');
  if ('or' in match) return match.or.map(matchWords).join(' or ');
  const verb = VERBS[match.operator][match.not ? 1 : 0];
  return match.operator === 'exists'
    ? `${match.key} ${verb}`
    : `${match.key} ${verb} ${match.value}`;
}

/** Each gate or stop of a route, in words: "stop when event.source.valid is false". */
function routeWords(route: Transformer.Route | undefined): string[] {
  if (route === undefined) return [];
  return getRouteGraph(route)
    .filter((node) => node.match || node.stop)
    .map((node) => {
      const action = node.stop ? 'stop' : `run ${node.targets.join(' then ')}`;
      return node.match ? `${action} when ${matchWords(node.match)}` : action;
    });
}

/** The transformers a route runs, in order, each followed by its own `next`. */
function chainIds(
  route: Transformer.Route | undefined,
  transformers: Record<string, Chained>,
  seen = new Set<string>(),
): string[] {
  if (route === undefined) return [];
  return getRouteGraph(route)
    .flatMap((node) => node.targets)
    .flatMap((id) => {
      if (seen.has(id)) return [];
      seen.add(id);
      return [id, ...chainIds(transformers[id]?.next, transformers, seen)];
    });
}

interface Step {
  kind: Kind;
  id: string;
  examples?: Flow.StepExamples;
}

/** A flow's steps and chains, every step in flow order. */
function stepsOf(file: Flow.Json, flowName: string) {
  const flow = file.flows[flowName];
  if (!flow) throw new Error(`The file has no flow "${flowName}"`);
  const transformers = flow.transformers ?? {};
  const sources = Object.entries(flow.sources ?? {});
  const destinations = Object.entries(flow.destinations ?? {});
  const pre = sources.map(([id, source]): [string, string[]] => [
    id,
    chainIds(source.next, transformers),
  ]);
  const collector = chainIds(flow.collector?.next, transformers);
  const post = destinations.map(([id, destination]): [string, string[]] => [
    id,
    chainIds(destination.before, transformers),
  ]);
  const transformerIds = new Set([
    ...pre.flatMap(([, ids]) => ids),
    ...collector,
    ...post.flatMap(([, ids]) => ids),
    ...Object.keys(transformers),
  ]);
  const step =
    (kind: Kind) =>
    ([id, entry]: [string, { examples?: Flow.StepExamples }]): Step => ({
      kind,
      id,
      examples: entry.examples,
    });
  const order: Step[] = [
    ...sources.map(step('sources')),
    ...[...transformerIds].map((id) =>
      step('transformers')([id, transformers[id] ?? {}]),
    ),
    ...destinations.map(step('destinations')),
  ];
  return { flow, sources, destinations, pre, collector, post, order };
}

const list = (ids: string[]) =>
  ids.length > 1
    ? `${ids.slice(0, -1).join(', ')} and ${ids[ids.length - 1]}`
    : (ids[0] ?? '');

/**
 * The FlowMap props that draw one flow of a flow file: its sources, the
 * `source.next`, `collector.next` and `before` chains, its destinations, and
 * every gate or stop of a chain as a marker in words. A flow without steps
 * gives no stages.
 */
export function flowMapProps(
  file: Flow.Json,
  flowName: string,
  { highlight = [], from = {} }: FlowMapOptions = {},
): FlowMapProps {
  const { flow, sources, destinations, pre, collector, post, order } = stepsOf(
    file,
    flowName,
  );
  if (!order.length) return {};

  const stage = (kind: Kind, id: string): FlowStageConfig => {
    const pointer = `/flows/${flowName}/${kind}/${id}`;
    const provider = from[pointer];
    const own = highlight.some(
      (h) =>
        h === pointer ||
        (h.startsWith(`${pointer}/`) &&
          !/^\/(next|before)(\/|$)/.test(h.slice(pointer.length))),
    );
    return {
      label: id,
      highlight: own,
      link: provider?.href ?? false,
      // Inside the box: a description below it would run into a stacked step.
      ...(provider
        ? {
            text: 'already in your flow',
            linkLabel: `${id}, already in your flow: ${provider.label}`,
          }
        : {}),
    };
  };
  const chain = (chains: [string, string[]][]) => {
    const record: Record<string, FlowTransformerConfig> = {};
    for (const [, ids] of chains)
      ids.forEach((id, index) => {
        const next = ids[index + 1];
        record[id] = {
          ...stage('transformers', id),
          ...(next ? { next } : {}),
        };
      });
    return record;
  };
  const head = (ids: readonly string[]) => (ids[0] ? { next: ids[0] } : {});

  const markers: FlowMarker[] = [];
  const mark = (
    position: FlowMarkerPosition,
    where: string,
    route: Transformer.Route | undefined,
  ) =>
    routeWords(route).map((text) => {
      markers.push({ position, text });
      return `${where}: ${text}.`;
    });
  const routes = [
    ...sources.flatMap(([id, source]) =>
      mark(`source-${id}-right`, `After ${id}`, source.next),
    ),
    ...mark('collector-right', 'After the collector', flow.collector?.next),
    ...destinations.flatMap(([id, destination]) =>
      mark(`destination-${id}-left`, `Before ${id}`, destination.before),
    ),
  ];

  const platform = flow.config?.platform;
  const path = [
    list(sources.map(([id]) => id)),
    ...new Set(pre.flatMap(([, ids]) => ids)),
    'collector',
    ...collector,
    ...new Set(post.flatMap(([, ids]) => ids)),
    list(destinations.map(([id]) => id)),
  ].filter(Boolean);
  const name = platform
    ? `${platform[0].toUpperCase()}${platform.slice(1)} flow`
    : 'Flow';

  return {
    'aria-label': [`${name}: ${path.join(', then ')}.`, ...routes].join(' '),
    sources: Object.fromEntries(
      pre.map(([id, ids]) => [id, { ...stage('sources', id), ...head(ids) }]),
    ),
    preTransformers: chain(pre),
    collector: { highlight: false, link: false },
    ...(collector.length
      ? { collectorTransformers: chain([['collector', collector]]) }
      : {}),
    postTransformers: chain(post),
    destinations: Object.fromEntries(
      post.map(([id, ids]) => [
        id,
        { ...stage('destinations', id), ...(ids[0] ? { before: ids[0] } : {}) },
      ]),
    ),
    ...(markers.length ? { markers } : {}),
  };
}

/** Every leaf of a JSON value by dot path; an empty object or list is a leaf. */
function leaves(
  value: unknown,
  path = '',
  found = new Map<string, unknown>(),
): Map<string, unknown> {
  const entries = Array.isArray(value)
    ? value.map((item, index): [string, unknown] => [String(index), item])
    : isObject(value)
      ? Object.entries(value)
      : [];
  if (!entries.length) found.set(path, value);
  for (const [key, item] of entries)
    leaves(item, path ? `${path}.${key}` : key, found);
  return found;
}

/** The leaves `b` differs from `a` in, each with its value in `b`. */
function changes(a: unknown, b: unknown): [string, unknown, boolean][] {
  const left = leaves(a);
  const right = leaves(b);
  return [...new Set([...left.keys(), ...right.keys()])]
    .filter(
      (key) =>
        !left.has(key) ||
        !right.has(key) ||
        JSON.stringify(left.get(key)) !== JSON.stringify(right.get(key)),
    )
    .map((key) => [key, right.get(key), right.has(key)]);
}

function status(kind: Kind, example: Flow.StepExample): string {
  const out = example.out ?? [];
  if (kind === 'destinations') return out.length ? 'sent' : 'not sent';
  if (kind === 'sources') return out.length ? 'captured' : 'not captured';
  const returned = out.find(([head]) => head === 'return');
  if (!returned) return 'unchanged';
  const value = returned[1];
  if (value === false) return 'dropped';
  const event = isObject(value) && isObject(value.event) ? value.event : value;
  const changed = changes(example.in, event);
  return changed.length
    ? changed
        .map(([key, leaf, kept]) =>
          kept ? `${key}: ${JSON.stringify(leaf)}` : `${key} removed`,
        )
        .join(', ')
    : 'unchanged';
}

/**
 * The proof of a flow as rows: one per example name, one cell per step that
 * has an example of that name, in flow order. Variations (examples with
 * their own settings or config) follow the other rows; examples that are
 * not public are left out.
 */
export function proofRows(file: Flow.Json, flowName: string): ProofRow[] {
  const { order } = stepsOf(file, flowName);
  const rows = new Map<string, ProofRow>();

  for (const { kind, id: step, examples } of order) {
    for (const [exampleName, example] of Object.entries(examples ?? {})) {
      if (example.public === false) continue;
      let row = rows.get(exampleName);
      if (!row) {
        const event = isObject(example.in) ? example.in : {};
        row = {
          exampleName,
          title: example.title ?? exampleName,
          event: {
            name: typeof event.name === 'string' ? event.name : exampleName,
            ...(event.data !== undefined ? { data: event.data } : {}),
            ...(Array.isArray(event.nested) ? { nested: event.nested } : {}),
          },
          cells: [],
        };
        rows.set(exampleName, row);
      }
      if (isObject(example.settings)) row.settings ??= example.settings;
      if (isObject(example.config)) row.config ??= example.config;

      if (kind === 'destinations' && !example.out?.length && !row.differsIn) {
        const sent = Object.values(examples ?? {}).filter(
          (sibling) => sibling.out?.length,
        );
        for (const sibling of sent) {
          const differs = changes(example.in, sibling.in).filter(
            ([key]) => key !== 'id',
          );
          if (differs.length === 1) {
            row.differsIn = differs[0][0];
            break;
          }
        }
      }

      row.cells.push({
        step,
        status: status(kind, example),
        description: example.description ?? '',
        example,
      });
    }
  }

  const all = [...rows.values()];
  const variation = (row: ProofRow) => !!(row.settings || row.config);
  return [...all.filter((row) => !variation(row)), ...all.filter(variation)];
}
