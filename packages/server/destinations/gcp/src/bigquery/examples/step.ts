import type { Flow, WalkerOS } from '@walkeros/core';
import { getEvent } from '@walkeros/core';
import { eventToRow } from '../eventToRow';

// Build-time version define: the collector stamps it as source.release.
declare const __VERSION__: string;

/**
 * Mirror of push.ts via eventToRow() -- produces a flat 15-column row
 * with nested object/array values JSON-stringified. Imported directly
 * from the runtime helper so the step examples stay in sync with what
 * push.ts actually emits to JSONWriter.appendRows. The collector adds its
 * release to the event's `source` before the row is built.
 */
function expectedRow(event: WalkerOS.Event) {
  const release = { [event.source.platform ?? 'default']: __VERSION__ };
  return eventToRow({ ...event, source: { ...event.source, release } });
}

/** Page view -- one row appended through JSONWriter.appendRows([row]). */
const pageViewEvent = getEvent('page view', {
  timestamp: 1700001100000,
  data: { id: '/docs', title: 'Documentation' },
  source: { type: 'express', platform: 'server' },
});

export const pageView: Flow.StepExample = {
  title: 'Page view',
  description:
    'A page view is appended as one row through the BigQuery Storage Write API JSONWriter. Nested objects/arrays in data, source, etc. are JSON-stringified by eventToRow.',
  in: pageViewEvent,
  mapping: undefined,
  out: [['JSONWriter.appendRows', [expectedRow(pageViewEvent)]]],
};

/**
 * Purchase -- nested array in data.items is JSON.stringified into the
 * data column of the appended row.
 */
const purchaseEvent = getEvent('order complete', {
  timestamp: 1700001101000,
  data: {
    id: 'ORD-500',
    value: 199.99,
    items: [{ sku: 'SKU-1', qty: 2 }],
  },
  source: { type: 'express', platform: 'server' },
});

export const purchase: Flow.StepExample = {
  title: 'Purchase',
  description:
    'An order event is appended as a single row through JSONWriter.appendRows. The entire nested data object (including arrays like items) is JSON-stringified into the data column via eventToRow().',
  in: purchaseEvent,
  mapping: undefined,
  out: [['JSONWriter.appendRows', [expectedRow(purchaseEvent)]]],
};

/** A silent rule appends no row. */
export const silentRule: Flow.StepExample = {
  public: false,
  description: 'A rule with silent: true appends no row.',
  in: getEvent('page view', { timestamp: 1700000000500 }),
  mapping: { silent: true },
  out: [],
};

/**
 * A failed append: the Storage Write call fails, so the row is not written
 * and the push fails, retryable, instead of counting as delivered. An append
 * the server answers with an error status (a quota, a dropped table) fails
 * the same way, retryable only for the statuses the SDK retries itself.
 */
export const appendFailed: Flow.StepExample = {
  public: false,
  description:
    'A failed Storage Write append fails the push, retryable, instead of counting as delivered.',
  in: getEvent('page view', { timestamp: 1700001102000 }),
  respond: { error: 'network' },
  out: [
    [
      'JSONWriter.appendRows',
      [expectedRow(getEvent('page view', { timestamp: 1700001102000 }))],
    ],
  ],
  outcome: { status: 'failed', code: 'transport', retryable: true },
};

/** A data mapping that resolves to nothing writes nothing, never the whole event. */
export const consentGatedDataDenied: Flow.StepExample = {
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
