import type { Flow } from '@walkeros/core';
import { createEvent, getEvent } from '@walkeros/core';
import type { Format } from '../types';

/**
 * Raw filename-config shape accepted in step examples and flow.json.
 * Mirrors the runtime Settings.filename but types `fn` as string so
 * `$code:` tags (resolved at bundle time by walkerOS) are expressible
 * here without casting to a function type.
 */
export interface FileSettingsJson {
  filename:
    | string
    | {
        key?: string;
        fn?: string | ((value: unknown) => unknown);
        value?: unknown;
      };
  format?: Format;
  fields?: string[];
}

/*
 * `out` is modeled at intent level as a single `['fs.writeFile', path, line]`
 * tuple per event (even though the destination internally uses a persistent
 * createWriteStream + write). This matches the design doc's preference for
 * readable intent-level callable tuples over stream-chain fidelity.
 *
 * Dropped / ignored events produce `out: []`.
 */

/** Default JSONL append. Static filename, all defaults. */
export const jsonlDefault: Flow.StepExample<FileSettingsJson> = {
  title: 'JSONL append',
  description:
    'An event is appended as a single JSON line to a static filename using default JSONL formatting.',
  in: getEvent('page view', { timestamp: 1700000000000 }),
  settings: { filename: 'events.jsonl' },
  out: [
    [
      'fs.writeFile',
      'events.jsonl',
      // JSONL framework contract: JSON.stringify(event) + '\n'.
      // The test recomputes this from example.in for the jsonl default to
      // avoid duplicating the full event shape here.
      'jsonl:event',
    ],
  ],
};

/** Compact TSV access log with selected fields. */
export const tsvLog: Flow.StepExample<FileSettingsJson> = {
  title: 'TSV log',
  description:
    'An event is written as a tab-separated line selecting specific fields for a compact access-log style file.',
  in: getEvent('page view', {
    timestamp: 1700000000000,
    data: { id: '/docs', title: 'Docs' },
    user: { session: 'sess-1' },
    source: {
      type: 'browser',
      platform: 'web',
      url: 'https://example.com/docs',
      referrer: 'https://example.com/',
    },
  }),
  settings: {
    filename: 'logs/access.tsv',
    format: 'tsv',
    fields: [
      'timestamp',
      'user.session',
      'name',
      'source.url',
      'data.title',
      'source.referrer',
    ],
  },
  out: [
    [
      'fs.writeFile',
      'logs/access.tsv',
      '1700000000000\tsess-1\tpage view\thttps://example.com/docs\tDocs\thttps://example.com/\n',
    ],
  ],
};

/** Tenant sharding via plain key extraction. */
export const jsonlTenantShardKey: Flow.StepExample<FileSettingsJson> = {
  title: 'Tenant sharding',
  description:
    'The filename is resolved from an event field so events are partitioned into per-tenant JSONL files.',
  in: createEvent({
    name: 'custom event',
    timestamp: 1700000000000,
    data: { tenant: 'acme' },
  }),
  settings: {
    filename: { key: 'data.tenant' },
    format: 'jsonl',
  },
  out: [['fs.writeFile', 'acme', 'jsonl:event']],
};

/**
 * Daily rotation via a mapping fn. In flow.json this is authored as a
 * `$code:` string; walkerOS compiles it to a function at bundle time. For
 * in-process tests we pass the already-compiled function directly so the
 * example exercises the same code path without needing the bundler.
 */
export const jsonlDailyRotation: Flow.StepExample<FileSettingsJson> = {
  title: 'Daily rotation',
  description:
    'A mapping function derives a date-stamped filename from the event timestamp to rotate JSONL files daily.',
  in: getEvent('order complete', {
    timestamp: Date.UTC(2026, 3, 15, 12, 34, 56),
    data: { id: 'ORD-1' },
  }),
  settings: {
    filename: {
      fn: (value) => {
        const event = value as { timestamp?: number };
        const ts = event.timestamp ?? 0;
        return `events-${new Date(ts).toISOString().slice(0, 10)}.jsonl`;
      },
    },
    format: 'jsonl',
  },
  out: [['fs.writeFile', 'events-2026-04-15.jsonl', 'jsonl:event']],
};

/** CSV with an object cell. data is JSON-stringified, properly quoted. */
export const csvObjectCell: Flow.StepExample<FileSettingsJson> = {
  title: 'CSV with object cell',
  description:
    'An event is written as a CSV row with the data object JSON-stringified and properly quoted for embedded commas and quotes.',
  in: getEvent('page view', {
    timestamp: 1700000000000,
    data: { id: '/', title: 'Hello, "World"', count: 3 },
  }),
  settings: {
    filename: 'events.csv',
    format: 'csv',
    fields: ['timestamp', 'name', 'data'],
  },
  out: [
    [
      'fs.writeFile',
      'events.csv',
      '1700000000000,page view,"{""id"":""/"",""title"":""Hello, \\""World\\"""",""count"":3}"\n',
    ],
  ],
};

/** A silent rule writes no line. */
export const silentRule: Flow.StepExample<FileSettingsJson> = {
  public: false,
  description: 'A rule with silent: true writes no line.',
  in: getEvent('page view', { timestamp: 1700000000000 }),
  settings: { filename: 'events.jsonl' },
  mapping: { silent: true },
  out: [],
};

/** A data mapping that resolves to nothing writes nothing, never the whole event. */
export const consentGatedDataDenied: Flow.StepExample<FileSettingsJson> = {
  public: false,
  description:
    'A data mapping that resolves to nothing writes nothing: its only value waits for marketing consent.',
  in: getEvent('product view', {
    consent: { functional: true },
    user: { email: 'person@example.com' },
  }),
  settings: { filename: 'events.jsonl' },
  mapping: {
    data: {
      map: { email: { key: 'user.email', consent: { marketing: true } } },
    },
  },
  out: [],
};
