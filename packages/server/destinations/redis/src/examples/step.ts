import type { Flow, WalkerOS } from '@walkeros/core';
import { createEvent, getEvent } from '@walkeros/core';
import type { Settings } from '../types';

// Build-time version define: the collector stamps it as source.release.
declare const __VERSION__: string;

/** An event as its JSON: the collector appends the release to source. */
function json(event: WalkerOS.Event): string {
  const release = { [event.source.platform ?? 'default']: __VERSION__ };
  return JSON.stringify({ ...event, source: { ...event.source, release } });
}

const pageView = getEvent('page view', { timestamp: 1700000100000 });

/**
 * Default JSON serialization -- single 'event' field with full event JSON.
 */
export const jsonDefault: Flow.StepExample<Partial<Settings>> = {
  title: 'Default stream',
  description:
    'An event is appended to the configured Redis stream via XADD with the full event JSON as a single field.',
  in: pageView,
  out: [['Redis.Client.xadd', 'walkeros:events', '*', 'event', json(pageView)]],
};

const order = getEvent('order complete', {
  timestamp: 1700000101000,
  data: { id: 'ORD-400', value: 99.99, currency: 'EUR' },
});

/**
 * Order event -- verifies different event types pass through correctly.
 */
export const orderComplete: Flow.StepExample<Partial<Settings>> = {
  title: 'Order event',
  description:
    'An order complete event is appended to the Redis stream alongside other event types for downstream consumers.',
  in: order,
  out: [['Redis.Client.xadd', 'walkeros:events', '*', 'event', json(order)]],
};

const productView = getEvent('product view', { timestamp: 1700000102000 });

/**
 * With MAXLEN approximate trimming -- trimming args inserted before '*'.
 */
export const withMaxLen: Flow.StepExample<Partial<Settings>> = {
  title: 'MAXLEN trim',
  description:
    'XADD uses approximate MAXLEN trimming to cap the Redis stream length, discarding older entries efficiently.',
  in: productView,
  settings: {
    redis: {
      streamKey: 'walkeros:events',
      maxLen: 50000,
    },
  },
  out: [
    [
      'Redis.Client.xadd',
      'walkeros:events',
      'MAXLEN',
      '~',
      50000,
      '*',
      'event',
      json(productView),
    ],
  ],
};

/**
 * Exact MAXLEN trimming -- no '~' between MAXLEN and the count.
 */
export const withExactTrim: Flow.StepExample<Partial<Settings>> = {
  title: 'Exact trim',
  description:
    'XADD uses exact MAXLEN trimming to enforce a precise Redis stream length at the cost of extra work.',
  in: pageView,
  settings: {
    redis: {
      streamKey: 'walkeros:events',
      maxLen: 5000,
      exactTrimming: true,
    },
  },
  out: [
    [
      'Redis.Client.xadd',
      'walkeros:events',
      'MAXLEN',
      5000,
      '*',
      'event',
      json(pageView),
    ],
  ],
};

const identified = getEvent('order complete', {
  timestamp: 1700000107000,
  id: 'evt-1',
});

/**
 * Idempotent append -- IDMP with the event id, before any trimming args.
 */
export const idempotentAppend: Flow.StepExample<Partial<Settings>> = {
  title: 'Idempotent append',
  description:
    'With a producerId, XADD carries the event id as IDMP, so an event sent again is added once. Needs Redis 8.6 or later.',
  in: identified,
  settings: {
    redis: {
      streamKey: 'walkeros:events',
      producerId: 'walkeros-1',
    },
  },
  out: [
    [
      'Redis.Client.xadd',
      'walkeros:events',
      'IDMP',
      'walkeros-1',
      'evt-1',
      '*',
      'event',
      json(identified),
    ],
  ],
};

const routedOrder = getEvent('order complete', {
  timestamp: 1700000104000,
  data: { id: 'ORD-500', value: 42 },
});

/**
 * Stream key override per rule -- routes this event to a dedicated stream.
 */
export const streamKeyOverride: Flow.StepExample<Partial<Settings>> = {
  title: 'Stream key override',
  description:
    'A mapping rule routes the event to a dedicated Redis stream instead of the destination default.',
  in: routedOrder,
  mapping: {
    settings: {
      streamKey: 'walkeros:orders',
    },
  },
  out: [
    ['Redis.Client.xadd', 'walkeros:orders', '*', 'event', json(routedOrder)],
  ],
};

/**
 * Ignored event -- mapping.ignore: true produces no xadd call.
 */
export const ignoredEvent: Flow.StepExample<Partial<Settings>> = {
  public: false,
  in: createEvent({ name: 'debug noise', timestamp: 1700000105000 }),
  mapping: { ignore: true },
  out: [],
};

/**
 * Silent rule -- mapping.silent: true appends nothing.
 */
export const silentRule: Flow.StepExample<Partial<Settings>> = {
  public: false,
  description: 'A rule with silent: true appends nothing to the stream.',
  in: getEvent('page view', { timestamp: 1700000106000 }),
  mapping: { silent: true },
  out: [],
};

/** A data mapping that resolves to nothing writes nothing, never the whole event. */
export const consentGatedDataDenied: Flow.StepExample<Partial<Settings>> = {
  public: false,
  description:
    'A data mapping that resolves to nothing writes nothing: its only value waits for marketing consent.',
  in: getEvent('product view', {
    consent: { functional: true },
    user: { email: 'person@example.com' },
  }),
  mapping: {
    data: {
      map: { email: { key: 'user.email', consent: { marketing: true } } },
    },
  },
  out: [],
};
