import type { Flow, WalkerOS } from '@walkeros/core';
import { createEvent, getEvent } from '@walkeros/core';
import type { Format } from '../types';

// Build-time version define: the collector stamps it as source.release.
declare const __VERSION__: string;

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
  basePath?: string;
}

/** An event as its JSONL line: the collector appends the release to source. */
function jsonl(event: WalkerOS.Event): string {
  const release = { [event.source.platform ?? 'default']: __VERSION__ };
  return (
    JSON.stringify({ ...event, source: { ...event.source, release } }) + '\n'
  );
}

/*
 * `out` holds the write of each line. The file it goes to is the example's
 * `filename` (a mapped one resolved from the event), opened once and kept.
 */

const pageView = getEvent('page view', { timestamp: 1700000000000 });

/** Default JSONL append. Static filename, all defaults. */
export const jsonlDefault: Flow.StepExample<FileSettingsJson> = {
  title: 'JSONL append',
  description:
    'An event is appended as a single JSON line to a static filename using default JSONL formatting.',
  in: pageView,
  settings: { filename: 'events.jsonl' },
  out: [['fs.createWriteStream.write', jsonl(pageView)]],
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
      'fs.createWriteStream.write',
      '1700000000000\tsess-1\tpage view\thttps://example.com/docs\tDocs\thttps://example.com/\n',
    ],
  ],
};

/** TSV escapes a backslash, tab and line break inside a value. */
export const tsvEscapedValue: Flow.StepExample<FileSettingsJson> = {
  title: 'TSV escaped value',
  description:
    'A value holding a tab, a line break or a backslash is written escaped (\\t, \\n, \\r, \\\\), so the row keeps its columns.',
  in: getEvent('page view', {
    timestamp: 1700000000000,
    data: { title: 'a\tb\nc\\d' },
  }),
  settings: {
    filename: 'events.tsv',
    format: 'tsv',
    fields: ['name', 'data.title'],
  },
  out: [['fs.createWriteStream.write', 'page view\ta\\tb\\nc\\\\d\n']],
};

const tenantEvent = createEvent({
  name: 'custom event',
  timestamp: 1700000000000,
  data: { tenant: 'acme' },
});

/** Tenant sharding via plain key extraction. */
export const jsonlTenantShardKey: Flow.StepExample<FileSettingsJson> = {
  title: 'Tenant sharding',
  description:
    "The tenant value of each event names its JSONL file inside basePath, a folder of its own beside the flow's folder; a name that leaves it is refused.",
  in: tenantEvent,
  settings: {
    filename: { key: 'data.tenant' },
    basePath: '../tenants',
    format: 'jsonl',
  },
  out: [['fs.createWriteStream.write', jsonl(tenantEvent)]],
};

/** A mapped filename without a folder to stay inside is refused at init. */
export const filenameWithoutBase: Flow.StepExample<FileSettingsJson> = {
  public: false,
  title: 'Mapped filename without basePath',
  description:
    'A mapped filename without basePath fails init with config, and nothing is written.',
  in: tenantEvent,
  settings: { filename: { key: 'data.tenant' } },
  out: [],
  outcome: { status: 'failed', code: 'config', retryable: false },
};

/** A mapped filename that climbs out of basePath is refused. */
export const filenameLeavesBase: Flow.StepExample<FileSettingsJson> = {
  public: false,
  title: 'Mapped filename leaves basePath',
  description:
    'A mapped filename that resolves outside basePath fails the event with missing-input; no folder is created and nothing is written.',
  in: createEvent({
    name: 'custom event',
    timestamp: 1700000000000,
    data: { tenant: '../outside' },
  }),
  settings: { filename: { key: 'data.tenant' }, basePath: 'tenants' },
  out: [],
  outcome: { status: 'failed', code: 'missing-input', retryable: false },
};

/** An absolute mapped filename is refused. */
export const filenameAbsolute: Flow.StepExample<FileSettingsJson> = {
  public: false,
  title: 'Mapped filename is absolute',
  description:
    'An absolute mapped filename outside basePath fails the event with missing-input; no folder is created and nothing is written.',
  in: createEvent({
    name: 'custom event',
    timestamp: 1700000000000,
    data: { tenant: '/outside/events.jsonl' },
  }),
  settings: { filename: { key: 'data.tenant' }, basePath: 'tenants' },
  out: [],
  outcome: { status: 'failed', code: 'missing-input', retryable: false },
};

const orderComplete = getEvent('order complete', {
  timestamp: Date.UTC(2026, 3, 15, 12, 34, 56),
  data: { id: 'ORD-1' },
});

/**
 * Daily rotation via a mapping fn. In flow.json this is authored as a
 * `$code:` string; walkerOS compiles it to a function at bundle time. For
 * in-process tests we pass the already-compiled function directly so the
 * example exercises the same code path without needing the bundler.
 */
export const jsonlDailyRotation: Flow.StepExample<FileSettingsJson> = {
  title: 'Daily rotation',
  description:
    'A mapping function derives a date-stamped filename from the event timestamp to rotate JSONL files daily inside basePath.',
  in: orderComplete,
  settings: {
    filename: {
      fn: (value) => {
        const event = value as { timestamp?: number };
        const ts = event.timestamp ?? 0;
        return `events-${new Date(ts).toISOString().slice(0, 10)}.jsonl`;
      },
    },
    basePath: '../events',
    format: 'jsonl',
  },
  out: [['fs.createWriteStream.write', jsonl(orderComplete)]],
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
      'fs.createWriteStream.write',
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
