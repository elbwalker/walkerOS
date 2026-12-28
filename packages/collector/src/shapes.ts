import type { Collector, ShapeDigest, WalkerOS } from '@walkeros/core';
import {
  addEventShape,
  emptyShapes,
  getErrorMessage,
  getGrantedConsent,
  KEEPALIVE_BODY_BYTES,
  reportCause,
  shapeEntries,
  tryCatch,
} from '@walkeros/core';

/** One digest per grain. */
type Digests = Map<string, ShapeDigest>;

/** What each collector counts for its usage reports, of every event. */
const counted = new WeakMap<Collector.Instance, Digests>();

/** What each collector counts for its next page leave, of events with the consent. */
const consented = new WeakMap<
  Collector.Instance,
  { digests: Digests; consent: WalkerOS.Consent }
>();

/** Starts counting for the usage reports. */
export function enableShapes(collector: Collector.Instance): void {
  counted.set(collector, new Map());
}

/**
 * Counts an event under a name at a grain, `collector` or `source.<id>`: its
 * key paths and value types, never a value. `state` is the consent that applies
 * where the event carries none of its own. It runs on the event path, so it
 * never throws.
 */
export function countShape(
  collector: Collector.Instance,
  grain: string,
  event: WalkerOS.DeepPartialEvent,
  name: unknown,
  state: WalkerOS.Consent,
): void {
  const digests = counted.get(collector);
  if (digests) count(digests, grain, event, name);
  const leave = consented.get(collector);
  if (leave && tryCatch(isGranted)(leave.consent, state, event))
    count(leave.digests, grain, event, name);
}

function isGranted(
  required: WalkerOS.Consent,
  state: WalkerOS.Consent,
  event: WalkerOS.DeepPartialEvent,
): boolean {
  const states = Object.entries({ ...state, ...event.consent });
  return !!getGrantedConsent(
    required,
    Object.fromEntries(states.map(([key, granted]) => [key, !!granted])),
  );
}

function count(
  digests: Digests,
  grain: string,
  event: WalkerOS.DeepPartialEvent,
  name: unknown,
): void {
  tryCatch(() => {
    const digest = digests.get(grain) ?? emptyShapes();
    digests.set(grain, digest);
    // Reads through to the event: a copy would run its getters here, and one
    // that throws would lose the whole event to the count.
    const named: WalkerOS.DeepPartialEvent = Object.create(event, {
      name: { value: name },
    });
    addEventShape(digest, named);
  })();
}

/** The rows of every grain, each with the report's own columns. */
export function shapeRows<Base extends object>(
  collector: Collector.Instance,
  base: Base,
) {
  return [...(counted.get(collector) ?? [])].flatMap(([step, digest]) =>
    shapeEntries(digest).map((entry) => ({
      ...base,
      ...entry,
      step,
      is_gauge: 0,
      status: 0,
      retryable: 0,
      message: '',
    })),
  );
}

/**
 * Starts counting for the page leaves. Each `send` posts what came since the
 * last one, with the consent granted at that moment, and drops it without.
 */
export function startShapes(
  collector: Collector.Instance,
  options: NonNullable<Collector.Observe['shape']>,
  release: string,
): { send(isLeaving: boolean): Promise<void> } {
  const { url, token, consent } = options;
  const digests: Digests = new Map();
  consented.set(collector, { digests, consent });

  return {
    async send(isLeaving) {
      const sending = new Map(digests);
      // One leave can signal twice: the second finds nothing.
      digests.clear();
      if (!sending.size || !getGrantedConsent(consent, collector.consent))
        return;
      try {
        // A request without a preflight, which a leaving page would not wait
        // for: text in the body, the token too, and an answer nobody can read.
        await fetch(url, {
          method: 'POST',
          mode: 'no-cors',
          keepalive: true,
          credentials: 'omit',
          referrerPolicy: 'no-referrer',
          body: shapeBody({ token, release }, sending),
        });
      } catch (error) {
        const reason = getErrorMessage(error);
        // The page's promise can reject as it unloads while the request goes on.
        if (isLeaving)
          collector.logger.debug('Observe shape report has no answer', {
            error: reason,
          });
        else
          reportCause(
            collector,
            collector.logger,
            { step: 'observe.shape', code: 'report-failed' },
            'Observe shape report failed',
            { error: reason },
          );
      }
    },
  };
}

/** The counts of one event name, keyed as `shapeEntries` codes them. */
type Codes = Record<string, number>;

/**
 * The body of one leave, at most `KEEPALIVE_BODY_BYTES`: `collector` before the
 * sources, names by their events, every name before any paths. A name whose
 * paths do not fit has all its events in its overflow; one that does not fit at
 * all has them in the step's.
 */
function shapeBody(
  head: { token: string; release: string },
  digests: Digests,
): string {
  const encoder = new TextEncoder();
  const bytesOf = (value: unknown): number =>
    encoder.encode(JSON.stringify(value)).length;

  const steps = [...digests]
    .sort(([a], [b]) => Number(b === 'collector') - Number(a === 'collector'))
    .map(([step, digest]) => {
      const names = new Map<string, Codes>();
      for (const { name, code, value } of shapeEntries(digest)) {
        const codes = names.get(name) ?? {};
        codes[code] = value;
        names.set(name, codes);
      }
      names.delete('');
      return {
        step,
        digest,
        overflow: digest.overflow,
        names: [...names].sort(([, a], [, b]) => b[''] - a['']),
        listed: new Map<string, Codes>(),
      };
    });

  // Every step keeps room for its overflow, however many events end there.
  const least = steps.map(({ step, digest }) => [
    step,
    { '': { overflow: digest.events } },
  ]);
  let room =
    KEEPALIVE_BODY_BYTES -
    bytesOf({ ...head, shapes: Object.fromEntries(least) });
  const fits = (bytes: number): boolean => {
    if (bytes > room) return false;
    room -= bytes;
    return true;
  };

  for (const step of steps)
    for (const [name, codes] of step.names) {
      const events = codes[''];
      const cut = { '': events, ':overflow': events };
      // Its braces are the step's; a comma takes the place of one.
      if (fits(bytesOf({ [name]: cut }) - 1)) step.listed.set(name, cut);
      else step.overflow += events;
    }
  for (const { names, listed } of steps)
    for (const [name, codes] of names) {
      const cut = listed.get(name);
      if (cut && fits(bytesOf(codes) - bytesOf(cut))) listed.set(name, codes);
    }

  const shapes = steps.map(({ step, overflow, listed }) => [
    step,
    Object.fromEntries([...(overflow ? [['', { overflow }]] : []), ...listed]),
  ]);
  return JSON.stringify({ ...head, shapes: Object.fromEntries(shapes) });
}
