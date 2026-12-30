/**
 * Event shapes on a real collector, with the global fetch replaced by a
 * recorder: what is counted at which grain, when it is sent, and that neither
 * the counting nor the sending holds up an event or the counters.
 */
import { TextEncoder } from 'node:util';
import type {
  Collector,
  Destination,
  Logger,
  Mapping,
  ShapeEntry,
  Transformer,
  WalkerOS,
} from '@walkeros/core';
import {
  addShapeEntries,
  compareInventory,
  emptyShapes,
  KEEPALIVE_BODY_BYTES,
  SHAPE_BOUNDS,
} from '@walkeros/core';
import { startFlow } from '..';
import { shapeRows } from '../shapes';

const url = 'https://ingest.example.com/usage';
const token = 'usage-token-example';
const MINUTE = 60_000;
const release = `ver_${'x'.repeat(21)}`;
/** As long as makes a row take its usual 301 bytes besides name and path. */
const part = 'web-shop-production-eu';

const USAGE_COLUMNS = [
  'code',
  'final',
  'instance',
  'interval_s',
  'is_gauge',
  'message',
  'metric',
  'name',
  'part',
  'release',
  'reported_at',
  'retryable',
  'seq',
  'status',
  'step',
  'value',
];

type Row = Record<string, unknown>;

interface Answer {
  ok: boolean;
  status: number;
  headers: { get(name: string): string | null };
}

interface Request {
  at: number;
  body: string;
  rows: Row[];
  isShape: boolean;
  signal?: AbortSignal;
}

function answer(status: number, headers: Record<string, string> = {}): Answer {
  return {
    ok: status < 300,
    status,
    headers: { get: (name) => headers[name] ?? null },
  };
}

function later(ms: number): Promise<Answer> {
  return new Promise((resolve) => setTimeout(() => resolve(answer(200)), ms));
}

/** An answer that never comes, until the request is aborted. */
function hang({ signal }: Request): Promise<Answer> {
  return new Promise((_resolve, reject) => {
    signal?.addEventListener('abort', () => reject(new Error('aborted')));
  });
}

/** Records every request; `respond` answers those that carry shapes. */
function installFetch(
  respond: (request: Request) => Promise<Answer> = async () => answer(200),
  respondUsage: (request: Request) => Promise<Answer> = async () => answer(200),
) {
  const requests: Request[] = [];
  Object.defineProperty(globalThis, 'fetch', {
    configurable: true,
    writable: true,
    value: (_url: string, init: { body: string; signal?: AbortSignal }) => {
      const rows = init.body.split('\n').map((line): Row => JSON.parse(line));
      const isShape = rows.some(
        ({ metric }) => metric === 'events' || metric === 'shape',
      );
      const request = {
        at: Date.now(),
        body: init.body,
        rows,
        isShape,
        signal: init.signal,
      };
      requests.push(request);
      return isShape ? respond(request) : respondUsage(request);
    },
  });
  return {
    requests,
    usage: () => requests.filter(({ isShape }) => !isShape),
    shapes: () => requests.filter(({ isShape }) => isShape),
  };
}

/** Rows as `step | name | code | value`. */
function lines(rows: Row[]): string[] {
  return rows.map(({ step, name, code, value }) =>
    [step, name, code, value].join(' | '),
  );
}

async function flow(
  usage: Record<string, unknown> = {},
  run = true,
  push: Destination.PushFn = () => undefined,
) {
  const errors: string[] = [];
  const handler: Logger.Handler = (_level, message, context) => {
    errors.push(`${message} ${JSON.stringify(context)}`);
  };
  const { collector } = await startFlow({
    run,
    name: part,
    release,
    logger: { level: 'ERROR', handler },
    consent: { analytics: true },
    observe: { usage: { url, token, interval: 60, shape: true, ...usage } },
    destinations: { d: { code: { type: 'sink', config: {}, push } } },
  });
  await jest.advanceTimersByTimeAsync(0);
  return { collector, errors };
}

const view = (data: WalkerOS.Properties = { id: 1 }) => ({
  name: 'page view',
  data,
});

/** As many keys as one parent holds. */
function many(key: string): WalkerOS.Properties {
  return Object.fromEntries(
    Array.from({ length: SHAPE_BOUNDS.children }, (_, i) => [`${key}${i}`, 1]),
  );
}

/** An event whose rows fill several bodies. */
const wide = {
  ...view(many('key')),
  globals: many('key'),
  custom: many('key'),
};

beforeEach(() => {
  jest.useFakeTimers({ now: 1_700_000_000_000 });
});

afterEach(() => {
  Reflect.deleteProperty(globalThis, 'fetch');
  jest.useRealTimers();
});

it.each([undefined, false])(
  'counts and sends nothing with shape %s',
  async (shape) => {
    const { requests, shapes } = installFetch();
    const { collector } = await flow({ shape });
    await collector.push(view(), { id: 's' });
    await jest.advanceTimersByTimeAsync(61 * MINUTE);
    await collector.command('shutdown');

    expect(requests.length).toBeGreaterThan(60);
    expect(shapes()).toEqual([]);
    expect(shapeRows(collector, {})).toEqual([]);
  },
);

it.each([
  [{ shape: 'true' }, 'observe.usage.shape'],
  [{ shape: 1 }, 'observe.usage.shape'],
  [{ shape: true, shapes: true }, 'observe.usage.shapes'],
])('refuses usage with %j', async (usage, path) => {
  const { requests } = installFetch();
  const { collector, errors } = await flow(usage);
  await collector.push(view());
  await jest.advanceTimersByTimeAsync(2 * MINUTE);

  expect(errors).toEqual([expect.stringContaining(path)]);
  expect(requests).toEqual([]);
});

it('sends the counters, then the shapes in a request of their own', async () => {
  const { requests } = installFetch();
  const { collector, errors } = await flow();
  expect(requests).toHaveLength(1);

  await collector.push(view(), { id: 's' });
  await collector.push(view({ id: 'a', 'og:title': 'b' }));
  await jest.advanceTimersByTimeAsync(MINUTE);

  expect(requests.map(({ isShape }) => isShape)).toEqual([false, false, true]);
  const [, counters, { rows }] = requests;
  for (const row of rows) {
    expect(Object.keys(row).sort()).toEqual(USAGE_COLUMNS);
    expect(row).toMatchObject({
      instance: counters.rows[0].instance,
      seq: 2,
      final: 0,
      release,
      part,
      is_gauge: 0,
    });
  }
  expect(lines(rows)).toEqual(
    expect.arrayContaining([
      'source.s | page view |  | 1',
      'source.s | page view | data.id:number | 1',
      'collector | page view |  | 2',
      'collector | page view | data.id:present | 2',
      'collector | page view | data.id:number | 1',
      'collector | page view | data.id:string | 1',
      'collector | page view | data.og:title:string | 1',
    ]),
  );
  expect(errors).toEqual([]);
});

it('sends a new entry 10 minutes after the last attempt, the rest hourly and at the end', async () => {
  const { shapes } = installFetch();
  const { collector } = await flow();
  const start = Date.now();
  await collector.push(view());
  await jest.advanceTimersByTimeAsync(2 * MINUTE);
  const sentAt = () => shapes().map(({ at }) => (at - start) / MINUTE);
  expect(sentAt()).toEqual([1]);

  await collector.push(view({ sku: 1 }));
  await jest.advanceTimersByTimeAsync(20 * MINUTE);
  expect(sentAt()).toEqual([1, 11]);

  // Only a count that rose: no new entry.
  await collector.push(view());
  await jest.advanceTimersByTimeAsync(60 * MINUTE);
  expect(sentAt()).toEqual([1, 11, 71]);

  await collector.push(view());
  await collector.command('shutdown');
  const [last] = shapes().slice(-1);
  expect(last.rows.every(({ final }) => final === 1)).toBe(true);
  expect(lines(last.rows)).toContain('collector | page view |  | 4');
});

it('logs a refused shape report once and tries again after 10 minutes, the counters untouched', async () => {
  const { usage, shapes } = installFetch(async () => answer(403));
  const { collector, errors } = await flow();
  await collector.push(view());
  await jest.advanceTimersByTimeAsync(10 * MINUTE);

  expect(shapes()).toHaveLength(1);
  expect(errors).toEqual([
    expect.stringMatching(
      /^Observe shape report failed .*the data server refused the shape report: 403, last success never/,
    ),
  ]);
  expect(usage()).toHaveLength(11);
  expect(usage()[2].rows).toContainEqual(
    expect.objectContaining({
      step: 'observe.shape',
      metric: 'issue',
      code: 'report-failed',
      status: 403,
    }),
  );

  await jest.advanceTimersByTimeAsync(MINUTE);
  expect(shapes()).toHaveLength(2);
});

it('names the last good counters when they fail after good shapes', async () => {
  let isDown = false;
  const { shapes } = installFetch(
    () => later(5_000),
    async () => answer(isDown ? 500 : 200),
  );
  const { collector, errors } = await flow();
  await collector.push(view());
  await jest.advanceTimersByTimeAsync(MINUTE + 10_000);
  expect(shapes()).toHaveLength(1);
  isDown = true;
  await jest.advanceTimersByTimeAsync(MINUTE);

  expect(errors).toEqual([
    expect.stringMatching(
      /^Observe usage report failed .*last success 2023-11-14 22:14:20.000/,
    ),
  ]);
});

it('waits with the shapes for the retry of a report the door was not ready for', async () => {
  const answers = [answer(503, { 'Retry-After': '5' })];
  const { requests } = installFetch(undefined, async () => {
    await later(1_000);
    return answers.shift() ?? answer(200);
  });
  const { collector, errors } = await flow();
  await collector.push(view());
  await jest.advanceTimersByTimeAsync(10_000);

  expect(requests.map(({ isShape }) => isShape)).toEqual([false, false, true]);
  expect(errors).toEqual([]);
});

it('goes on with the counters beside a shape report still running when the next is due', async () => {
  const { usage, shapes } = installFetch(() => later(9_900));
  const { collector } = await flow();
  for (let source = 0; source < 8; source++)
    for (let i = 0; i < 12; i++)
      await collector.push(
        { name: `order complete${i}`, data: many('key'), globals: many('key') },
        { id: `s${source}` },
      );
  await jest.advanceTimersByTimeAsync(MINUTE);
  const start = Date.now();
  await jest.advanceTimersByTimeAsync(11 * MINUTE);

  // One body after another, and no second report beside them.
  expect(shapes().map(({ at }) => at)).toEqual(
    shapes().map((_, i) => start + i * 9_900),
  );
  expect(shapes().length).toBeGreaterThan((10 * MINUTE) / 9_900);
  expect(usage()).toHaveLength(13);
});

it('sends the final counters at once and ends in time beside a hung shape report', async () => {
  const { requests, usage } = installFetch(hang);
  const { collector } = await flow();
  await collector.push(wide);
  await jest.advanceTimersByTimeAsync(MINUTE);
  const before = requests.length;
  expect(requests[before - 1].isShape).toBe(true);

  let isDone = false;
  void collector.command('shutdown').then(() => {
    isDone = true;
  });
  await jest.advanceTimersByTimeAsync(0);
  expect(requests).toHaveLength(before + 1);
  expect(usage()[usage().length - 1].rows[0].final).toBe(1);

  await jest.advanceTimersByTimeAsync(3_000);
  expect(isDone).toBe(true);
  await jest.advanceTimersByTimeAsync(MINUTE);
  expect(requests).toHaveLength(before + 1);
});

it('starts no body of the final shapes after the deadline, and says so', async () => {
  const { shapes } = installFetch(() => later(1_600));
  const { collector, errors } = await flow();
  await collector.push(wide);
  const start = Date.now();
  void collector.command('shutdown');
  await jest.advanceTimersByTimeAsync(MINUTE);

  expect(shapes().map(({ at }) => at - start)).toEqual([0, 1_600]);
  expect(errors).toEqual([expect.stringContaining('no time left')]);
});

it('sends only the final shapes of a stop before the first beat', async () => {
  const { requests } = installFetch();
  const { collector } = await flow();
  await collector.push(view());
  await collector.command('shutdown');

  expect(requests.map(({ isShape, rows }) => [isShape, rows[0].final])).toEqual(
    [
      [false, 0],
      [false, 1],
      [true, 1],
    ],
  );
});

it('sends no final shapes when the final counters took all the time', async () => {
  const { shapes } = installFetch(undefined, async (request) =>
    request.rows[0].final ? hang(request) : answer(200),
  );
  const { collector, errors } = await flow();
  await collector.push(view());
  void collector.command('shutdown');
  await jest.advanceTimersByTimeAsync(MINUTE);

  expect(shapes()).toEqual([]);
  expect(errors).toEqual([
    expect.stringContaining('Observe usage report failed'),
  ]);
});

it('shows no key as absent when the second body of a report is refused', async () => {
  const answers: number[] = [];
  const { shapes } = installFetch(async () => answer(answers.shift() ?? 200));
  const { collector } = await flow();
  // The last key goes past the bound of its parent.
  const event = { ...wide, custom: { ...wide.custom, last: 1 } };
  await collector.push(event);
  await jest.advanceTimersByTimeAsync(MINUTE);
  const whole = shapes().length;
  await collector.push(event);
  answers.push(200, 429);
  await collector.command('shutdown');
  expect(shapes()).toHaveLength(whole + 2);

  const latest = new Map<string, ShapeEntry>();
  for (const { rows } of shapes().slice(0, -1))
    for (const { metric, name, code, value } of rows)
      if (metric === 'events' || metric === 'shape')
        latest.set([metric, name, code].join(), {
          metric,
          name: String(name),
          code: String(code),
          value: Number(value),
        });
  const seen = emptyShapes();
  expect(addShapeEntries(seen, [...latest.values()])).toBe(0);

  const requires = (keys: object) => ({
    type: 'object',
    required: Object.keys(keys),
  });
  const { data, globals, custom } = event;
  const schema = {
    ...requires({ data, globals, custom }),
    properties: {
      data: requires(data),
      globals: requires(globals),
      custom: requires(custom),
    },
  };
  const { events } = compareInventory(
    { rule: { events: { page: { view: schema } } } },
    seen,
  );
  const facts = events.flatMap(({ keys }) => keys.flatMap((key) => key.facts));
  // The rule was applied: its required keys are declared, without a type.
  expect(facts).toContain('untyped');
  expect(facts).not.toContain('required-absent');
  expect(latest.get('shape,page view,custom:overflow')?.value).toBe(2);
});

it('sends the final shapes with final set, after the final counters', async () => {
  const { requests } = installFetch(() => later(1_000));
  const { collector } = await flow();
  await collector.push(view());
  await jest.advanceTimersByTimeAsync(MINUTE);

  void collector.command('shutdown');
  await jest.advanceTimersByTimeAsync(3_000);

  expect(
    requests.slice(-3).map(({ isShape, rows }) => [isShape, rows[0].final]),
  ).toEqual([
    [true, 0],
    [false, 1],
    [true, 1],
  ]);
});

describe('grains', () => {
  const rename: Mapping.Config = {
    mapping: { page: { view: { name: 'screen open' } } },
  };

  it.each<[string, Mapping.Config]>([
    ['without a policy', rename],
    ['with a policy', { ...rename, policy: { 'data.set': { value: 1 } } }],
  ])(
    'counts the raw name at the source and the mapped one at the collector, %s',
    async (_, mapping) => {
      installFetch();
      const { collector } = await flow();
      await collector.push(view(), { id: 's', mapping });

      const rows = lines(shapeRows(collector, {}));
      expect(rows).not.toContain('source.s | page view | data.set:present | 1');
      expect(rows.filter((line) => line.includes('|  |'))).toEqual([
        'source.s | page view |  | 1',
        'collector | screen open |  | 1',
      ]);
    },
  );

  it('counts a held event once, when it is replayed', async () => {
    installFetch();
    const { collector } = await flow({}, false);
    await collector.push(view(), { id: 's' });
    expect(shapeRows(collector, {})).toEqual([]);

    await collector.command('run');
    expect(
      lines(shapeRows(collector, {})).filter((line) => line.includes('|  |')),
    ).toEqual(['source.s | page view |  | 1', 'collector | page view |  | 1']);
  });

  it.each<[string, Mapping.Config]>([
    ['its source denies consent', { consent: { marketing: true } }],
    ['its rule ignores', { mapping: { page: { view: { ignore: true } } } }],
  ])('counts no event %s', async (_, mapping) => {
    installFetch();
    const { collector } = await flow();
    await collector.push(view(), { id: 's', mapping });

    expect(shapeRows(collector, {})).toEqual([]);
  });
});

it('delivers an event that cannot be read, and counts it as overflow', async () => {
  installFetch();
  const delivered: string[] = [];
  const { collector } = await flow({}, true, (event) => {
    delivered.push(event.name);
  });
  let reads = 0;
  const result = await collector.push(
    {
      id: 'e1',
      name: 'page view',
      // Throws for the first reader, the count.
      get data(): WalkerOS.Properties {
        if (!reads++) throw new Error('val-getter');
        return { id: 1 };
      },
    },
    { id: 's' },
  );

  expect(result.ok).toBe(true);
  expect(delivered).toEqual(['page view']);
  expect(lines(shapeRows(collector, {}))).toEqual(
    expect.arrayContaining([
      'source.s | page view |  | 1',
      'source.s | page view | :overflow | 1',
      'collector | page view | data.id:number | 1',
    ]),
  );
});

it('sends what went past a bound as overflow, and no value', async () => {
  const { shapes } = installFetch();
  const { collector } = await flow();
  const keys = Object.fromEntries(
    Array.from({ length: 101 }, (_, i) => [`k${i}`, `val-${i}`]),
  );
  await collector.push({
    ...view(keys),
    user: { email: 'val-user@example.com', total: 918273 },
  });
  await collector.push({ name: `${'p'.repeat(60)} view`, data: {} });
  await jest.advanceTimersByTimeAsync(MINUTE);

  const rows = shapes().flatMap((request) => request.rows);
  expect(lines(rows)).toEqual(
    expect.arrayContaining([
      'collector |  | overflow | 1',
      'collector | page view | data:overflow | 1',
      'collector | page view | user.email:string | 1',
    ]),
  );
  const text = JSON.stringify(rows);
  expect(text).not.toContain('val-');
  expect(text).not.toContain('918273');
});

// 11 bodies of 60,000 bytes: four full steps stay below the ingest's burst.
it.each([
  ['short keys', 12, '商品 表示', '価格', 1_300],
  ['long keys', 12, '商品 表示', '価'.repeat(60), 900],
  ['200 short names', 200, 'a b', 'k', 1_800],
  ['100 order names', 100, 'order complete', 'quantity', 1_400],
])(
  'sends one full step in at most 11 bodies, with %s',
  async (_, count, name, key, least) => {
    const { shapes } = installFetch();
    const { collector } = await flow();
    const data = many(key);
    for (let i = 0; i < count; i++)
      await collector.push({ name: `${name}${i}`, data, globals: data });
    await jest.advanceTimersByTimeAsync(MINUTE);

    const rows = shapes().flatMap((request) => request.rows);
    expect(rows.some(({ code }) => code === ':overflow')).toBe(true);
    expect(rows.filter(({ metric }) => metric === 'events')).toHaveLength(
      count,
    );
    expect(rows.length).toBeGreaterThan(least);
    expect(shapes().length).toBeLessThanOrEqual(11);
    for (const { body } of shapes())
      expect(Buffer.byteLength(body)).toBeLessThanOrEqual(60_000);
  },
);

describe('as a page is left', () => {
  const shape = {
    url: 'https://ingest.example.com/shape',
    token: 'wos_shape_example',
    consent: { analytics: true },
  };
  const granted = { analytics: true };

  type Codes = Record<string, number>;

  interface Body {
    token: string;
    release: string;
    shapes: Record<string, Record<string, Codes>>;
  }

  interface Post {
    url: string;
    init: Record<string, unknown>;
    text: string;
    body: Body;
  }

  /** Records what goes to the shape route; anything else is answered 200. */
  function installPage(respond: () => Promise<Answer> = async () => answer(0)) {
    const posts: Post[] = [];
    const usage: string[] = [];
    Object.defineProperty(globalThis, 'fetch', {
      configurable: true,
      writable: true,
      value: (to: string, { body: text, ...init }: { body: string }) => {
        if (to !== shape.url) {
          usage.push(text);
          return Promise.resolve(answer(200));
        }
        posts.push({ url: to, init, text, body: JSON.parse(text) });
        return respond();
      },
    });
    return { posts, usage };
  }

  async function page(config: Collector.InitConfig = {}) {
    const lines: string[] = [];
    const handler: Logger.Handler = (level, message, context) => {
      lines.push(`${level} ${message} ${JSON.stringify(context)}`);
    };
    const { collector } = await startFlow({
      run: true,
      name: part,
      release,
      logger: { level: 'DEBUG', handler },
      observe: { shape },
      ...config,
    });
    return {
      collector,
      leave: () => collector.command('flush'),
      consent: (state: WalkerOS.Consent) => collector.command('consent', state),
      errors: () => lines.filter((line) => line.startsWith('0 ')),
      lines,
    };
  }

  /** The events of a step's names, its overflow under the empty name. */
  function events(post: Post, step = 'collector'): Codes {
    return Object.fromEntries(
      Object.entries(post.body.shapes[step] ?? {}).map(([name, codes]) => [
        name,
        name ? codes[''] : codes.overflow,
      ]),
    );
  }

  // jsdom has no TextEncoder; every browser has.
  beforeAll(() => {
    Object.defineProperty(globalThis, 'TextEncoder', {
      configurable: true,
      value: TextEncoder,
    });
  });
  afterAll(() => {
    Reflect.deleteProperty(globalThis, 'TextEncoder');
  });

  it('sends one simple request for a leave that signals twice, then only what came since', async () => {
    const { posts } = installPage();
    const { collector, leave, errors } = await page({ consent: granted });
    await collector.push(view(), { id: 's' });
    await collector.push(view({ id: 'a' }));
    await Promise.all([leave(), leave()]);

    expect(posts).toHaveLength(1);
    expect(posts[0].init).toEqual({
      method: 'POST',
      mode: 'no-cors',
      keepalive: true,
      credentials: 'omit',
      referrerPolicy: 'no-referrer',
    });
    expect(posts[0].body).toEqual({
      token: shape.token,
      release,
      shapes: {
        collector: {
          'page view': expect.objectContaining({
            '': 2,
            'data:present': 2,
            'data.id:present': 2,
            'data.id:number': 1,
            'data.id:string': 1,
            'consent.analytics:boolean': 2,
          }),
        },
        'source.s': {
          'page view': {
            '': 1,
            'data:present': 1,
            'data:object': 1,
            'data.id:present': 1,
            'data.id:number': 1,
          },
        },
      },
    });

    await collector.push({ name: 'order complete', data: {} });
    await leave();
    await leave();
    expect(posts.slice(1).map((post) => events(post))).toEqual([
      { 'order complete': 1 },
    ]);
    expect(errors()).toEqual([]);
  });

  // A browser allows 64 KiB of keepalive bodies in flight: only counts may be
  // refused for want of room, never events.
  it('starts the request of a destination batch before its own', async () => {
    const started: string[] = [];
    Object.defineProperty(globalThis, 'fetch', {
      configurable: true,
      writable: true,
      value: (to: string) => {
        started.push(to);
        return Promise.resolve(answer(0));
      },
    });
    const { collector, leave } = await page({
      consent: granted,
      destinations: {
        d: {
          code: {
            type: 'batched',
            config: {},
            push: () => undefined,
            pushBatch: () => fetch('events').then(() => undefined),
          },
          config: { batch: { wait: 60_000 } },
        },
      },
    });
    await collector.push(view());
    await leave();

    expect(started).toEqual(['events', shape.url]);
  });

  it.each<[string, WalkerOS.Consent | undefined, WalkerOS.Consent | undefined]>(
    [
      ['not decided yet', undefined, undefined],
      ['denied', { analytics: false }, undefined],
      ['granted for another key only', { marketing: true }, undefined],
      ['withdrawn before the leave', granted, { analytics: false }],
    ],
  )(
    'sends nothing with the consent %s, and none of it after a grant',
    async (_, consent, later) => {
      const { posts } = installPage();
      const run = await page({ consent });
      await run.collector.push(view(), { id: 's' });
      if (later) await run.consent(later);
      await run.leave();
      expect(posts).toEqual([]);

      await run.consent(granted);
      await run.leave();
      expect(posts).toEqual([]);

      await run.collector.push({ name: 'order complete', data: {} });
      await run.leave();
      expect(posts.map((post) => events(post))).toEqual([
        { 'order complete': 1 },
      ]);
    },
  );

  it('counts no event the grant overtakes in the chain of the collector', async () => {
    const { posts } = installPage();
    let release: () => void = () => undefined;
    const slow = new Promise<void>((resolve) => {
      release = resolve;
    });
    const code: Transformer.Init = async (context) => ({
      type: 'slow',
      config: context.config,
      push: async () => {
        await slow;
      },
    });
    const run = await page({ transformers: { slow: { code } }, next: 'slow' });
    const pushed = run.collector.push(view());
    await run.consent(granted);
    release();
    expect((await pushed).ok).toBe(true);
    await run.leave();

    expect(posts).toEqual([]);
  });

  it.each<[WalkerOS.Consent | undefined, WalkerOS.Consent, boolean]>([
    [granted, { analytics: false }, false],
    [granted, { marketing: true }, true],
    [undefined, granted, true],
  ])(
    'under %j, takes the consent %j of the event itself: %s',
    async (consent, own, isCounted) => {
      const { posts } = installPage();
      const run = await page({ consent });
      await run.collector.push({ ...view(), consent: own }, { id: 's' });
      await run.consent(granted);
      await run.leave();

      const counts = { 'page view': 1 };
      expect(posts.map((post) => events(post))).toEqual(
        isCounted ? [counts] : [],
      );
      expect(posts.map((post) => events(post, 'source.s'))).toEqual(
        isCounted ? [counts] : [],
      );
    },
  );

  it.each<[Record<string, unknown>, string]>([
    [{ url: undefined }, 'observe.shape.url'],
    [{ url: '/shape' }, 'observe.shape.url'],
    [{ token: undefined }, 'observe.shape.token'],
    [{ token: '' }, 'observe.shape.token'],
    [{ consent: undefined }, 'observe.shape.consent'],
    [{ consent: {} }, 'observe.shape.consent'],
    [{ consent: { analytics: false } }, 'observe.shape.consent'],
    [
      { consent: { analytics: true, marketing: 'true' } },
      'observe.shape.consent',
    ],
    [{ consent: ['analytics'] }, 'observe.shape.consent'],
    [{ interval: 60 }, 'observe.shape.interval'],
  ])('refuses the option with %j at %s', async (wrong, path) => {
    const { posts } = installPage();
    const observe: Collector.Observe = { shape: { ...shape, ...wrong } };
    const { collector, leave, errors } = await page({
      consent: granted,
      observe,
    });
    await collector.push(view());
    await leave();

    expect(errors()).toEqual([
      expect.stringMatching(
        new RegExp(`Invalid observe option at ${path}: .*; shape not started`),
      ),
    ]);
    expect(posts).toEqual([]);
  });

  it.each([
    ['many names', 25, '', 12, true],
    ['more names than fit', 50, '商'.repeat(48), 0, false],
    ['one name too large by itself', 1, '商'.repeat(50), 100, true],
  ])(
    'says what one body does not hold, with %s',
    async (_, count, pad, keys, isListed) => {
      const { posts } = installPage();
      const { collector, leave } = await page({ consent: granted });
      const data = Object.fromEntries(
        Array.from({ length: keys }, (_, i) => [`${pad}key${i}`, 1]),
      );
      const push = (i: number) =>
        collector.push({ name: `order${pad} done${i}`, data }, { id: 's' });
      for (let i = 0; i < count; i++) await push(i);
      // The last name has the most events.
      await push(count - 1);
      // No name a step lists: it is too long.
      await collector.push({ name: `${'p'.repeat(60)} view` }, { id: 's' });
      await leave();

      expect(posts).toHaveLength(1);
      const [{ text, body }] = posts;
      expect(Buffer.byteLength(text)).toBeLessThanOrEqual(KEEPALIVE_BODY_BYTES);
      expect(Object.keys(body.shapes)).toEqual(['collector', 'source.s']);
      for (const step of Object.keys(body.shapes)) {
        const sum = Object.values(events(posts[0], step)).reduce(
          (a, b) => a + b,
        );
        expect(sum).toBe(count + 2);
      }
      const names = Object.entries(body.shapes.collector).filter(
        ([name]) => name,
      );
      // Whole, or its events alone with as many in its overflow.
      for (const [, codes] of names)
        if (codes[':overflow'])
          expect(codes).toEqual({ '': codes[''], ':overflow': codes[''] });
      expect(names.some(([, codes]) => codes[':overflow'])).toBe(true);
      expect(names[0][1]['']).toBe(2);
      expect(names).toHaveLength(count);
      expect(body.shapes['source.s'][''].overflow === 1).toBe(isListed);

      // The reader of the layout takes every row.
      const digest = emptyShapes();
      const rows = Object.entries(body.shapes.collector).flatMap(
        ([name, codes]) =>
          Object.entries(codes).map(([code, value]) => ({
            metric: code && name ? ('shape' as const) : ('events' as const),
            name,
            code,
            value,
          })),
      );
      expect(addShapeEntries(digest, rows)).toBe(0);
      expect(digest.events).toBe(count + 2);
    },
  );

  it('sends no value, id, time or address', async () => {
    const { posts } = installPage();
    const { collector, leave } = await page({ consent: granted });
    await collector.push(
      {
        ...view({ id: 'val-data', price: 918273 }),
        id: 'val-id',
        user: { email: 'val-user@example.com', session: 'val-session' },
        context: { test: ['val-context', 0] },
        source: { type: 'browser', url: 'https://shop.example.com/val-url' },
        timestamp: 1_700_000_000_123,
      },
      { id: 's' },
    );
    await leave();

    expect(Object.keys(posts[0].body)).toEqual(['token', 'release', 'shapes']);
    expect(posts[0].text).toContain('user.email:string');
    for (const value of ['val-', '918273', '1700000', 'https', part])
      expect(posts[0].text).not.toContain(value);
  });

  it('leaves the counts of the usage reports as they are, and takes none from them', async () => {
    const { posts, usage } = installPage();
    const { collector, leave, consent } = await page({
      observe: { usage: { url, token, shape: true }, shape },
    });
    await collector.push(view());
    await consent(granted);
    await collector.push(view());
    await leave();
    await collector.push(view());
    await collector.command('shutdown');

    expect(posts.map((post) => events(post))).toEqual([
      { 'page view': 1 },
      { 'page view': 1 },
    ]);
    const rows = usage[usage.length - 1]
      .split('\n')
      .map((line): Row => JSON.parse(line));
    expect(lines(rows)).toContain('collector | page view |  | 3');
  });

  it.each([
    ['at a leave', 'flush', 0],
    ['at a shutdown', 'shutdown', 1],
  ])(
    'names a request that failed %s, and delivers on',
    async (_, command, expected) => {
      installPage(async () => {
        throw new TypeError('Failed to fetch');
      });
      const run = await page({ consent: granted });
      await run.collector.push(view());
      expect((await run.collector.command(command)).ok).toBe(true);
      await jest.advanceTimersByTimeAsync(0);

      // A promise that rejects as the page unloads says nothing for sure.
      expect(run.errors()).toHaveLength(expected);
      expect(
        run.lines.filter((line) => line.includes('Failed to fetch')),
      ).toEqual([expect.stringContaining('Observe shape report')]);
    },
  );

  it('ends a shutdown in time beside a request without an answer', async () => {
    const { posts } = installPage(() => new Promise(() => undefined));
    const { collector } = await page({ consent: granted });
    await collector.push(view());
    let isDone = false;
    void collector.command('shutdown').then(() => {
      isDone = true;
    });
    await jest.advanceTimersByTimeAsync(3_000);

    expect(posts).toHaveLength(1);
    expect(isDone).toBe(true);
  });
});
