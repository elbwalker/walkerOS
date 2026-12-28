import type { WalkerOS } from './types';
import { isArray, isObject, isString } from './is';
import { tryCatch } from './tryCatch';

/** The value types a shape knows. An integer and a decimal are both `number`. */
export const SHAPE_TYPES = [
  'string',
  'number',
  'boolean',
  'null',
  'object',
  'array',
] as const;

export type ShapeType = (typeof SHAPE_TYPES)[number];

/** The parts of an event a shape covers. */
export const SHAPE_SECTIONS = [
  'data',
  'globals',
  'custom',
  'user',
  'context',
  'nested',
  'consent',
] as const satisfies ReadonlyArray<keyof WalkerOS.Event>;

/**
 * Bounds of one step's digest: event names, child keys per parent, characters
 * of a key, depth (the event at 0, a section at 1), `path:type` entries,
 * `present` and overflow slots included, and the bytes of all its usage rows,
 * which keep them within 11 bodies of 60,000. Entries leave room for the rows
 * of every name `names` allows, so the bytes never refuse a name.
 */
export const SHAPE_BOUNDS = {
  names: 200,
  children: 100,
  keyLength: 64,
  depth: 6,
  entries: 2000,
  bytes: 645_000,
} as const;

type Bounds = Record<keyof typeof SHAPE_BOUNDS, number>;

export interface PathDigest {
  /** Events that carry the path. */
  present: number;
  /** Events per type seen at the path; a path under `*` can count several. */
  types: Partial<Record<ShapeType, number>>;
  /** Events with children at this path that went past a bound. */
  overflow?: number;
}

export interface NameDigest {
  events: number;
  /** Events with entries past the step's entry bound, or that threw when read. */
  overflow: number;
  /** Keyed by dot path, `*` for the items of an array. */
  paths: Record<string, PathDigest>;
}

/** Names, paths, types and counts of the events a step saw, never a value. */
export interface ShapeDigest {
  events: number;
  /** Events without a usable name, or past the bound of names. */
  overflow: number;
  names: Record<string, NameDigest>;
}

export function emptyShapes(): ShapeDigest {
  return { events: 0, overflow: 0, names: {} };
}

/** Whether a dot path can name the key: `getByPath` reads `.` and `*` itself. */
export function isPathSegment(key: string): boolean {
  return key !== '' && key !== '*' && !key.includes('.');
}

/** Whether a name or key is short enough and free of control characters. */
function isKept(text: string, bounds: Bounds): boolean {
  return text.length <= bounds.keyLength && !/\p{Cc}/u.test(text);
}

/** Undefined for what JSON leaves out, such as `undefined` or a function. */
export function shapeType(value: unknown): ShapeType | undefined {
  if (value === null) return 'null';
  if (isArray(value)) return 'array';
  const type = typeof value;
  return type === 'string' ||
    type === 'number' ||
    type === 'boolean' ||
    type === 'object'
    ? type
    : undefined;
}

/** What a step's rows take, held against the bounds of the same names. */
interface Size {
  names: number;
  entries: number;
  bytes: number;
}

interface Tally extends Size {
  children: Map<NameDigest, Map<string, number>>;
}

/**
 * Running totals, so that a new key costs no walk over the whole digest. They
 * hold while only `addEventShape` and `addShapeEntries` change a digest they
 * have counted into.
 */
const tallies = new WeakMap<ShapeDigest, Tally>();

/** The other columns of a usage row: 289 to 305 bytes as measured. */
const ROW_BYTES = 300;

/** The bytes of a row in JSON, its text the event name and the path. */
function rowBytes(text: string): number {
  const encoded = encodeURIComponent(JSON.stringify(text));
  return ROW_BYTES + encoded.replace(/%../g, '_').length - 2;
}

/**
 * The events row of a name, and the overflow row it needs once nothing else
 * fits.
 */
function nameBytes(name: string): number {
  return 2 * rowBytes(name);
}

/** The most those two rows take for each name still to come, 3 bytes a character. */
function reservedBytes(names: number, bounds: Bounds): number {
  const left = Math.max(0, bounds.names - names);
  return left * 2 * (ROW_BYTES + 3 * bounds.keyLength);
}

/**
 * Takes the room of one more entry, its text the name and the path, unless it
 * would pass a bound.
 */
function addEntry(size: Size, text: string, bounds: Bounds): boolean {
  if (size.entries >= bounds.entries) return false;
  const bytes = size.bytes + rowBytes(text);
  if (bytes + reservedBytes(size.names, bounds) > bounds.bytes) return false;
  size.entries++;
  size.bytes = bytes;
  return true;
}

function getTally(digest: ShapeDigest): Tally {
  const known = tallies.get(digest);
  if (known) return known;

  const tally: Tally = {
    names: 0,
    entries: 0,
    // The row of the events without a listed name.
    bytes: ROW_BYTES,
    children: new Map(),
  };
  for (const [name, shape] of Object.entries(digest.names)) {
    tally.names++;
    tally.bytes += nameBytes(name);
    const children = new Map<string, number>();
    for (const [path, at] of Object.entries(shape.paths)) {
      const slots =
        1 + Object.keys(at.types).length + (at.overflow === undefined ? 0 : 1);
      tally.entries += slots;
      tally.bytes += slots * rowBytes(name + path);
      const parent = parentOf(path);
      children.set(parent, (children.get(parent) ?? 0) + 1);
    }
    tally.children.set(shape, children);
  }
  tallies.set(digest, tally);
  return tally;
}

/** The path that holds a path, empty for a section. */
function parentOf(path: string): string {
  return path.slice(0, Math.max(0, path.lastIndexOf('.')));
}

function childrenOf(tally: Tally, shape: NameDigest): Map<string, number> {
  const known = tally.children.get(shape);
  if (known) return known;
  const children = new Map<string, number>();
  tally.children.set(shape, children);
  return children;
}

function ownName(digest: ShapeDigest, name: string): NameDigest | undefined {
  const { names } = digest;
  return Object.prototype.hasOwnProperty.call(names, name)
    ? names[name]
    : undefined;
}

function getName(
  digest: ShapeDigest,
  name: unknown,
  bounds: Bounds,
): NameDigest | undefined {
  if (!isString(name) || !name || !isKept(name, bounds)) return;
  const known = ownName(digest, name);
  if (known) return known;
  const tally = getTally(digest);
  if (tally.names >= bounds.names) return;
  tally.names++;
  tally.bytes += nameBytes(name);
  const shape: NameDigest = { events: 0, overflow: 0, paths: {} };
  // Defined, not assigned: an event may be named `__proto__`.
  Object.defineProperty(digest.names, name, {
    value: shape,
    configurable: true,
    enumerable: true,
    writable: true,
  });
  return shape;
}

/** What one event adds to a path. */
interface Seen {
  types: Set<ShapeType>;
  overflow: boolean;
  /** What was walked here: a list whose items hold it would never end. */
  walked?: WeakSet<object>;
}

/**
 * Counts one event into the digest, in place: which paths it carries and with
 * which types. A path counts once per event, however many items hold it. What
 * goes past a bound counts as overflow of its parent, its name or the digest.
 * Never throws: an event that throws when read is overflow, and nothing else
 * of it counts.
 */
export function addEventShape(
  digest: ShapeDigest,
  event: WalkerOS.DeepPartialEvent,
  bounds: Bounds = SHAPE_BOUNDS,
): void {
  const tally = getTally(digest);
  digest.events++;
  const name = tryCatch(() => event.name)();
  const shape = getName(digest, name, bounds);
  if (!shape) {
    digest.overflow++;
    return;
  }
  shape.events++;

  const children = childrenOf(tally, shape);
  // Counted into the digest only once the whole event was read.
  const seen = new Map<string, Seen>();
  const added = new Map<string, number>();
  const size: Size = {
    names: tally.names,
    entries: tally.entries,
    bytes: tally.bytes,
  };
  let isFull = false;

  const hasRoom = (path: string): boolean => {
    const added = addEntry(size, `${name}${path}`, bounds);
    if (!added) isFull = true;
    return added;
  };

  const countOverflow = (path: string): void => {
    const at = seen.get(path);
    if (at && !at.overflow)
      at.overflow = shape.paths[path]?.overflow !== undefined || hasRoom(path);
  };

  const walk = (
    parent: string,
    key: string,
    value: unknown,
    depth: number,
  ): void => {
    const type = shapeType(value);
    if (!type) return;
    if (depth > bounds.depth) return countOverflow(parent);

    const path = parent ? `${parent}.${key}` : key;
    const known = shape.paths[path];
    let at = seen.get(path);
    if (!at) {
      if (!known) {
        const siblings = added.get(parent) ?? 0;
        if (parent && (children.get(parent) ?? 0) + siblings >= bounds.children)
          return countOverflow(parent);
        if (!hasRoom(path)) return;
        added.set(parent, siblings + 1);
      }
      at = { types: new Set(), overflow: false };
      seen.set(path, at);
    }
    if (
      !at.types.has(type) &&
      (known?.types[type] !== undefined || hasRoom(path))
    )
      at.types.add(type);

    if (typeof value !== 'object' || value === null) return;
    at.walked ??= new WeakSet();
    if (at.walked.has(value)) return;
    at.walked.add(value);

    if (isArray(value)) {
      // JSON writes null for an item it cannot hold.
      for (const item of value)
        walk(path, '*', shapeType(item) ? item : null, depth + 1);
    } else if (isObject(value)) {
      for (const [name, child] of Object.entries(value)) {
        if (isPathSegment(name) && isKept(name, bounds))
          walk(path, name, child, depth + 1);
        else if (shapeType(child)) countOverflow(path);
      }
    }
  };

  const isRead = tryCatch(() => {
    for (const section of SHAPE_SECTIONS) walk('', section, event[section], 1);
    return true;
  })();
  if (!isRead) {
    shape.overflow++;
    return;
  }

  for (const [path, { types, overflow }] of seen) {
    const at = (shape.paths[path] ??= { present: 0, types: {} });
    at.present++;
    for (const type of types) at.types[type] = (at.types[type] ?? 0) + 1;
    if (overflow) at.overflow = (at.overflow ?? 0) + 1;
  }
  for (const [parent, count] of added)
    children.set(parent, (children.get(parent) ?? 0) + count);
  tally.entries = size.entries;
  tally.bytes = size.bytes;
  if (isFull) shape.overflow++;
}

/** One row of a digest on the wire: an event name, or a path with one slot. */
export interface ShapeEntry {
  metric: 'events' | 'shape';
  /** Empty for the events without a usable name or past the bound of names. */
  name: string;
  /**
   * `<path>:<slot>` of a shape, the slot a type, `present` or `overflow`; with
   * an empty path, the name's own overflow. Empty for the events of a name,
   * `overflow` for those the empty name holds.
   */
  code: string;
  value: number;
}

type ShapeSlot = 'present' | 'overflow' | ShapeType;

/** Every entry of a digest, overflow included; none for an empty one. */
export function shapeEntries(digest: ShapeDigest): ShapeEntry[] {
  const entries: ShapeEntry[] = [];
  const add = (
    metric: ShapeEntry['metric'],
    name: string,
    code: string,
    value: number | undefined,
  ): void => {
    if (value) entries.push({ metric, name, code, value });
  };

  add('events', '', 'overflow', digest.overflow);
  for (const [name, shape] of Object.entries(digest.names)) {
    add('events', name, '', shape.events);
    add('shape', name, ':overflow', shape.overflow);
    for (const [path, at] of Object.entries(shape.paths)) {
      add('shape', name, `${path}:present`, at.present);
      add('shape', name, `${path}:overflow`, at.overflow);
      for (const type of SHAPE_TYPES)
        add('shape', name, `${path}:${type}`, at.types[type]);
    }
  }
  return entries;
}

/** A shape's code taken apart, or undefined for one no digest writes. */
function readCode(
  code: unknown,
  bounds: Bounds,
): { path: string; slot: ShapeSlot } | undefined {
  if (!isString(code)) return;
  // The last colon: a key may hold one, a slot never does.
  const at = code.lastIndexOf(':');
  const word = code.slice(at + 1);
  const slot: ShapeSlot | undefined =
    word === 'present' || word === 'overflow'
      ? word
      : SHAPE_TYPES.find((type) => type === word);
  if (at < 0 || !slot) return;

  const path = code.slice(0, at);
  if (!path) return slot === 'overflow' ? { path, slot } : undefined;
  const [section, ...keys] = path.split('.');
  return SHAPE_SECTIONS.some((known) => known === section) &&
    keys.length < bounds.depth &&
    keys.every((key) => key !== '' && isKept(key, bounds))
    ? { path, slot }
    : undefined;
}

/** A sum that stays a count `addShapeEntries` accepts, whatever was sent. */
function sum(a: number, b: number): number {
  return Math.min(a + b, Number.MAX_SAFE_INTEGER);
}

/**
 * Adds rows to a digest, in place, whatever their order, and answers how many
 * it refused: a row no digest writes, or one whose name or parent path no row
 * holds. It trusts no row, since a browser may have sent it. What goes past a
 * bound counts as overflow, once per call with the largest count cut there: the
 * rows may be of the same events.
 */
export function addShapeEntries(
  digest: ShapeDigest,
  entries: readonly ShapeEntry[],
  bounds: Bounds = SHAPE_BOUNDS,
): number {
  const tally = getTally(digest);
  let refused = 0;
  /** What went past a bound with all below it: names, and names with a path. */
  const cut = new Set<string>();
  const rows = new Map<
    string,
    { name: string; path: string; slot: ShapeSlot; value: number }
  >();

  for (const { metric, name, code, value } of entries) {
    const isNamed = isString(name) && name !== '' && isKept(name, bounds);
    const at =
      metric === 'shape' && isNamed ? readCode(code, bounds) : undefined;
    if (!Number.isSafeInteger(value) || value < 1) refused++;
    else if (at) {
      const key = `${name}\n${code}`;
      rows.set(key, {
        name,
        ...at,
        value: sum(rows.get(key)?.value ?? 0, value),
      });
    } else if (
      metric === 'events' &&
      (isNamed ? code === '' : name === '' && code === 'overflow')
    ) {
      digest.events = sum(digest.events, value);
      const shape = getName(digest, name, bounds);
      if (shape) shape.events = sum(shape.events, value);
      else {
        digest.overflow = sum(digest.overflow, value);
        cut.add(name);
      }
    } else refused++;
  }

  /** The largest count cut at a name or path, or its own overflow row. */
  const over = new Map<NameDigest | PathDigest, number>();
  const countOverflow = (
    shape: NameDigest,
    name: string,
    path: string,
    value: number,
  ): void => {
    const at = path ? shape.paths[path] : shape;
    const hasSlot =
      at.overflow !== undefined ||
      over.has(at) ||
      addEntry(tally, name + path, bounds);
    const target = hasSlot ? at : shape;
    over.set(target, Math.max(over.get(target) ?? 0, value));
  };

  // A path needs its parent, and its types need the path: presence comes
  // first, a shorter path before a longer one.
  const rank = (slot: ShapeSlot): number =>
    slot === 'present' ? 0 : slot === 'overflow' ? 2 : 1;
  const sorted = [...rows.values()].sort(
    (a, b) => rank(a.slot) - rank(b.slot) || a.path.length - b.path.length,
  );
  for (const { name, path, slot, value } of sorted) {
    const shape = ownName(digest, name);
    if (!shape) {
      if (!cut.has(name)) refused++;
      continue;
    }
    const at = shape.paths[path];
    const key = `${name}\n${path}`;
    if (slot === 'present') {
      const parent = parentOf(path);
      const children = childrenOf(tally, shape);
      const siblings = children.get(parent) ?? 0;
      if (at) at.present = sum(at.present, value);
      else if (parent && !shape.paths[parent]) {
        if (cut.has(`${name}\n${parent}`)) cut.add(key);
        else refused++;
      } else if (parent && siblings >= bounds.children) {
        cut.add(key);
        countOverflow(shape, name, parent, value);
      } else if (!addEntry(tally, name + path, bounds)) {
        cut.add(key);
        countOverflow(shape, name, '', value);
      } else {
        children.set(parent, siblings + 1);
        shape.paths[path] = { present: value, types: {} };
      }
    } else if (path && !at) {
      if (!cut.has(key)) refused++;
    } else if (slot === 'overflow') countOverflow(shape, name, path, value);
    else if (
      at.types[slot] !== undefined ||
      addEntry(tally, name + path, bounds)
    )
      at.types[slot] = sum(at.types[slot] ?? 0, value);
    else countOverflow(shape, name, '', value);
  }

  for (const [at, value] of over) at.overflow = sum(at.overflow ?? 0, value);
  return refused;
}
