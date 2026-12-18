import type { Flow } from '@walkeros/core';
import { createEvent, getEvent } from '@walkeros/core';
import type { Settings } from '../types';

/**
 * Default JSON serialization -- single 'event' field with full event JSON.
 */
export const jsonDefault: Flow.StepExample<Partial<Settings>> = {
  title: 'Default stream',
  description:
    'An event is appended to the configured Redis stream via XADD with the full event JSON as a single field.',
  in: getEvent('page view', {
    timestamp: 1700000100000,
  }),
  out: [['client.xadd', ['walkeros:events', '*', 'event', 'json:event']]],
};

/**
 * Order event -- verifies different event types pass through correctly.
 */
export const orderComplete: Flow.StepExample<Partial<Settings>> = {
  title: 'Order event',
  description:
    'An order complete event is appended to the Redis stream alongside other event types for downstream consumers.',
  in: getEvent('order complete', {
    timestamp: 1700000101000,
    data: { id: 'ORD-400', value: 99.99, currency: 'EUR' },
  }),
  out: [['client.xadd', ['walkeros:events', '*', 'event', 'json:event']]],
};

/**
 * With MAXLEN approximate trimming -- trimming args inserted before '*'.
 */
export const withMaxLen: Flow.StepExample<Partial<Settings>> = {
  title: 'MAXLEN trim',
  description:
    'XADD uses approximate MAXLEN trimming to cap the Redis stream length, discarding older entries efficiently.',
  in: getEvent('product view', { timestamp: 1700000102000 }),
  settings: {
    redis: {
      streamKey: 'walkeros:events',
      maxLen: 50000,
    },
  },
  out: [
    [
      'client.xadd',
      ['walkeros:events', 'MAXLEN', '~', 50000, '*', 'event', 'json:event'],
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
  in: getEvent('page view', {
    timestamp: 1700000103000,
  }),
  settings: {
    redis: {
      streamKey: 'walkeros:events',
      maxLen: 5000,
      exactTrimming: true,
    },
  },
  out: [
    [
      'client.xadd',
      ['walkeros:events', 'MAXLEN', 5000, '*', 'event', 'json:event'],
    ],
  ],
};

/**
 * Stream key override per rule -- routes this event to a dedicated stream.
 */
export const streamKeyOverride: Flow.StepExample<Partial<Settings>> = {
  title: 'Stream key override',
  description:
    'A mapping rule routes the event to a dedicated Redis stream instead of the destination default.',
  in: getEvent('order complete', {
    timestamp: 1700000104000,
    data: { id: 'ORD-500', value: 42 },
  }),
  mapping: {
    settings: {
      streamKey: 'walkeros:orders',
    },
  },
  out: [['client.xadd', ['walkeros:orders', '*', 'event', 'json:event']]],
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
