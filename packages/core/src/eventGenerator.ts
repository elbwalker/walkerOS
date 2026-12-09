import type { WalkerOS } from './types';
import { assign } from './assign';
import { fnv1a64 } from './deriveSpanId';
import { getSpanId } from './getSpanId';
import { clone } from './clone';
import { isArray, isObject } from './is';
import { defaultContracts, type StandardEventName } from './contracts';

/**
 * Fixed timestamp of every generated event (2023-11-14T22:13:20Z, in
 * milliseconds), so generated events are the same on every run and day.
 */
const TIMESTAMP = 1700000000000;

/**
 * Creates a complete event with default values.
 * Used for testing and debugging.
 *
 * Models a post-collector event: `source` always carries the run-stamped
 * `count` and `trace`, so a generated event matches one that has been pushed
 * through the collector. Override via `props.source` if needed.
 *
 * @param props - Properties to override the default values.
 * @returns A complete event.
 */
export function createEvent(
  props: WalkerOS.DeepPartialEvent = {},
): WalkerOS.Event {
  const timestamp = props.timestamp || TIMESTAMP;
  const id = props.id || getSpanId();

  const defaultEvent: WalkerOS.Event = {
    name: 'entity action',
    data: {
      string: 'foo',
      number: 1,
      boolean: true,
      array: [0, 'text', false],
      not: undefined,
    },
    context: { dev: ['test', 1] },
    globals: { lang: 'elb' },
    custom: { completely: 'random' },
    user: { id: 'us3r', device: 'c00k13', session: 's3ss10n' },
    nested: [
      {
        entity: 'child',
        data: { is: 'subordinated' },
      },
    ],
    consent: { functional: true },
    id,
    trigger: 'test',
    entity: 'entity',
    action: 'action',
    timestamp,
    timing: 3.14,
    source: {
      type: 'collector',
      schema: '4',
    },
  };

  // Note: Always prefer the props over the defaults

  // Merge properties
  const event = assign(defaultEvent, props, { merge: false });

  // Mirror collector output: generated events always carry the run-stamped
  // source fields (per-run count and a fixed, deterministic trace) so an event
  // built from this helper matches a pushed event without tests having to
  // assert them, and two generator calls produce equal events. Any source
  // fields provided via props still win.
  event.source = {
    count: 1,
    trace: '0a1b2c3d4e5f60718293a4b5c6d7e8f9',
    ...event.source,
  };

  // Update conditions

  // Entity and action from event
  if (props.name) {
    const [entity, action] = props.name.split(' ') ?? [];

    if (entity && action) {
      event.entity = entity;
      event.action = action;
    }
  }

  return event;
}

/**
 * Creates a complete standard event: the first example of the event in
 * `defaultContracts`, completed by `createEvent`.
 * Used for testing and debugging.
 *
 * The output is stable: the timestamp is fixed and the id is derived from the
 * name (16 lowercase hex characters), so the same name gives the same event on
 * every call, run and day. A name no contract defines gives the generic event
 * of `createEvent` under that name.
 *
 * @param name - The standard event to create.
 * @param props - Properties to override the example's, each replaced whole.
 * @returns A complete event.
 */
export function getEvent(
  name: StandardEventName = 'entity action',
  props: Omit<WalkerOS.DeepPartialEvent, 'name'> = {},
): WalkerOS.Event {
  const id = props.id || fnv1a64(name);
  const example = firstExample(name);
  // A contract event defaults only data and nested to empty; every other part
  // the example leaves out takes createEvent's defaults.
  const empty = example ? { data: {}, nested: [] } : {};
  // A copy, so a caller that changes its event never changes the contract.
  return createEvent({ ...empty, ...clone(example), ...props, name, id });
}

// The first example of the contract event `name`, none for a name no contract
// defines.
function firstExample(name: string): WalkerOS.DeepPartialEvent | undefined {
  const [entity, action] = name.split(' ');
  for (const rule of Object.values(defaultContracts)) {
    const examples = rule.events?.[entity]?.[action]?.examples;
    if (isArray(examples) && isObject(examples[0])) return examples[0];
  }
}
