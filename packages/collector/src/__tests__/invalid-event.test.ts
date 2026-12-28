import type {
  Collector,
  Destination,
  Logger,
  Transformer,
  WalkerOS,
} from '@walkeros/core';
import { Level } from '@walkeros/core';
import { startFlow } from '../flow';

interface LogRecord {
  level: Level;
  message: string;
  context: Logger.LogContext;
}

/**
 * A real flow whose emitted log records are captured through the public
 * logger handler, so assertions read actual output instead of a mock's shape.
 * WARN level keeps both warns and errors visible. A capture destination
 * records what is delivered.
 */
async function createTestFlow(
  records: LogRecord[],
  {
    consent,
    ...config
  }: Pick<Collector.InitConfig, 'next' | 'transformers'> &
    Pick<Destination.Config, 'consent'> = {},
) {
  const delivered: WalkerOS.Event[] = [];
  const capture: Destination.Instance = {
    type: 'capture',
    config: { consent },
    push: (event) => {
      delivered.push(event);
    },
  };
  const flow = await startFlow({
    ...config,
    logger: {
      level: Level.WARN,
      handler: (level, message, context) => {
        records.push({ level, message, context });
      },
    },
    destinations: { capture: { code: capture } },
  });

  return { ...flow, delivered };
}

async function createTestCollector(
  records: LogRecord[],
): Promise<Collector.Instance> {
  return (await createTestFlow(records)).collector;
}

const invalidEvents: Array<[WalkerOS.DeepPartialEvent, string]> = [
  [{}, 'Event name is required'],
  [{ name: 'page' }, 'Event name is invalid'],
];

describe('invalid inbound events', () => {
  let records: LogRecord[];

  beforeEach(() => {
    records = [];
  });

  it.each(invalidEvents)(
    'rejects %p as invalid input with the reason',
    async (event, message) => {
      const collector = await createTestCollector(records);

      const result = await collector.push(event, { id: 'web' });

      expect(result).toEqual(
        expect.objectContaining({ ok: false, invalid: true, error: message }),
      );
    },
  );

  it('logs one error per source and window, carrying only the reason', async () => {
    const collector = await createTestCollector(records);

    await collector.push({}, { id: 'web' });
    await collector.push({}, { id: 'web' });

    expect(records).toEqual([
      {
        level: Level.ERROR,
        message:
          'invalid event rejected (repeats within a minute are counted in status.sources.web.rejected)',
        context: {
          step: 'source.web',
          code: 'invalid',
          error: 'Event name is required',
        },
      },
    ]);
  });

  it('counts invalid events as source rejections, not failures', async () => {
    const collector = await createTestCollector(records);

    await collector.push({}, { id: 'web' });
    await collector.push({}, { id: 'web' });

    expect(collector.status.failed).toBe(0);
    expect(collector.status.sources.web?.rejected).toBe(2);
  });

  it('does not count a rejection without a source id', async () => {
    const collector = await createTestCollector(records);

    const result = await collector.push({});

    expect(result.invalid).toBe(true);
    expect(collector.status.sources).toEqual({});
  });

  // A wrong-typed name is client input, not a walkerOS fault. Without the type
  // guard it reaches split() and throws a TypeError, which the push boundary
  // classifies as a pipeline failure: a 500 with a stack instead of a 400.
  it.each([
    ['a number', 1],
    ['an object', {}],
    ['a boolean', true],
  ])('rejects %s name as invalid input', async (_label, name) => {
    const collector = await createTestCollector(records);

    const result = await collector.push({ name } as never, { id: 'web' });

    expect(result.ok).toBe(false);
    expect(result.invalid).toBe(true);
    expect(result.error).toBe('Event name is invalid');
    expect(collector.status.failed).toBe(0);
    expect(collector.status.sources.web?.rejected).toBe(1);
  });

  // Destructuring defaults only fill `undefined`, so an explicit null source
  // reached the dereference below it and threw.
  it('treats a null source as absent rather than crashing', async () => {
    const collector = await createTestCollector(records);

    const result = await collector.push(
      { name: 'page view', source: null } as never,
      { id: 'web' },
    );

    expect(result.ok).toBe(true);
    expect(collector.status.failed).toBe(0);
  });
});

/** A partial event whose fields hold what no type allows. */
function eventWith(fields: object): WalkerOS.DeepPartialEvent {
  return Object.assign({ name: 'page view' }, fields);
}

describe('values an event cannot hold', () => {
  const NOW = 1_700_000_000_000;
  let records: LogRecord[];

  beforeEach(() => {
    records = [];
    jest.useFakeTimers({ now: NOW });
  });

  afterEach(() => {
    jest.useRealTimers();
  });

  const cycle: WalkerOS.AnyObject = { id: 'p1' };
  cycle.self = cycle;
  const broken = {
    id: 'p1',
    get price() {
      throw new Error('no price');
    },
  };
  const gap = [1.5];
  gap[2] = 3;

  it.each<[string, unknown, unknown]>([
    ['a function is left out', { id: 'p1', callback: () => 1 }, { id: 'p1' }],
    ['a BigInt is left out', { id: 'p1', total: BigInt(1) }, { id: 'p1' }],
    [
      'an object that holds itself is left out',
      { id: 'p1', cycle },
      { id: 'p1' },
    ],
    ['a getter that throws is left out', broken, { id: 'p1' }],
    [
      'an infinite number is left out',
      { id: 'p1', price: Infinity },
      { id: 'p1' },
    ],
    [
      'an own __proto__ key is left out',
      JSON.parse('{"id":"p1","__proto__":{"admin":true}}'),
      { id: 'p1' },
    ],
    [
      'a list keeps the place of a value left out',
      { prices: [1.5, () => 1, 3] },
      { prices: [1.5, undefined, 3] },
    ],
    ['an empty place in a list closes', { prices: gap }, { prices: [1.5, 3] }],
    [
      'a URL arrives as its address',
      { id: 'p1', url: new URL('https://shop.example/p1') },
      { id: 'p1', url: 'https://shop.example/p1' },
    ],
    [
      'a Date becomes milliseconds and null stays',
      { id: 'p1', at: new Date(5), coupon: null },
      { id: 'p1', at: 5, coupon: null },
    ],
  ])('%s, the event arrives with the rest', async (_case, data, left) => {
    const { collector, delivered } = await createTestFlow(records);

    const result = await collector.push(
      eventWith({ data, custom: { kept: [1, 'a', true] } }),
    );

    expect(result.ok).toBe(true);
    expect(result.event?.data).toStrictEqual(left);
    expect(delivered).toHaveLength(1);
    expect(delivered[0].data).toStrictEqual(left);
    expect(delivered[0].custom).toStrictEqual({ kept: [1, 'a', true] });
    expect(records).toEqual([]);
  });

  it.each<[keyof WalkerOS.Event, unknown, unknown]>([
    ['data', 'hello', {}],
    ['data', cycle, {}],
    ['data', Object.assign([], { price: 1 }), {}],
    ['context', 'home', {}],
    ['globals', 'home', { plan: 'pro' }],
    ['globals', cycle, { plan: 'pro' }],
    ['globals', broken, { plan: 'pro' }],
    ['custom', ['a'], {}],
    ['user', ['a'], { id: 'u1' }],
    ['nested', { a: 1 }, []],
    [
      'source',
      'web',
      expect.objectContaining({ type: 'collector', schema: '4' }),
    ],
  ])(
    'replaces %s it cannot use by what a missing one gets, and names it once',
    async (field, value, expected) => {
      const { collector, delivered } = await createTestFlow(records);
      await collector.command('user', { id: 'u1' });
      await collector.command('globals', { plan: 'pro' });

      await collector.push(eventWith({ [field]: value }));

      expect(delivered[0][field]).toEqual(expected);
      expect(records).toEqual([
        {
          level: Level.WARN,
          message: `event ${field} corrected`,
          context: {
            step: 'collector',
            code: `${field}-corrected`,
            event: 'page view',
          },
        },
      ]);
    },
  );

  // As lazy neighbours: each read of a link makes a new object, so a walk that
  // goes every way has no end. The count ends it here.
  it('leaves out only the value that has no end', async () => {
    const { collector, delivered } = await createTestFlow(records);
    let links = 0;
    const page = (n: number): WalkerOS.AnyObject => ({
      rows: Array(100).fill(n),
      get next() {
        return links++ < 100_000 ? page(n + 1) : undefined;
      },
      get before() {
        return links++ < 100_000 ? page(n - 1) : undefined;
      },
    });

    await collector.push(eventWith({ data: { page: page(1), id: 'p1' } }));

    expect(Object.keys(delivered[0].data)).toEqual(['id']);
    expect(links).toBeLessThan(100_000);
    expect(records).toEqual([]);
  });

  // PHP writes an empty object as an empty list.
  it.each<[keyof WalkerOS.Event, unknown]>([
    ['data', {}],
    ['context', {}],
    ['globals', { plan: 'pro' }],
    ['custom', {}],
    ['user', { id: 'u1' }],
    ['source', expect.not.objectContaining({ type: 'collector' })],
  ])(
    'takes an empty list in %s as an empty object',
    async (field, expected) => {
      const { collector, delivered } = await createTestFlow(records);
      await collector.command('user', { id: 'u1' });
      await collector.command('globals', { plan: 'pro' });

      await collector.push(eventWith({ [field]: [] }));

      expect(delivered[0][field]).toEqual(expected);
      expect(records).toEqual([]);
    },
  );

  // A batch written as JSON fails as a whole over one value too deep for the
  // stack, and how deep that is varies: so events of several depths.
  it.each<[keyof WalkerOS.Event]>([
    ['data'],
    ['context'],
    ['globals'],
    ['custom'],
    ['user'],
    ['nested'],
    ['source'],
    ['consent'],
    ['trigger'],
    ['entity'],
    ['timestamp'],
  ])(
    'values too deep in %s cost no other event of the batch',
    async (field) => {
      const arrived: WalkerOS.Event[] = [];
      const { collector } = await startFlow({
        destinations: {
          d: {
            code: {
              type: 'd',
              config: { batch: { wait: 1000 } },
              push: () => undefined,
              pushBatch: ({ events }) => {
                arrived.push(...JSON.parse(JSON.stringify(events)));
              },
            },
          },
        },
      });

      await collector.push({ name: 'order complete' });
      for (let levels = 2000; levels <= 8000; levels += 500) {
        const deep = JSON.parse(
          '{"a":'.repeat(levels) + '1' + '}'.repeat(levels),
        );
        await collector.push(
          eventWith({ [field]: field === 'nested' ? [deep] : deep }),
        );
      }
      await collector.push({ name: 'order complete' });
      await collector.command('flush');

      expect(
        arrived.filter(({ name }) => name === 'order complete'),
      ).toHaveLength(2);
    },
  );

  it.each<[string, object, string]>([
    ['context', { context: { page: [() => 1, 1] } }, 'context.page.0'],
    ['data', { data: { prices: [NaN, 3] } }, 'data.prices.0'],
    [
      'nested',
      { nested: [{ entity: 'item', context: { list: [() => 1, 2] } }] },
      'nested.0.context.list.0',
    ],
  ])(
    'maps no neighbour in place of a value left out in %s',
    async (_field, fields, key) => {
      const sent: unknown[] = [];
      const { collector } = await startFlow({
        destinations: {
          d: {
            code: {
              type: 'd',
              config: { data: { map: { it: { key, value: 'none' } } } },
              push: (_event, { data }) => void sent.push(data),
            },
          },
        },
      });

      await collector.push(eventWith(fields));

      expect(sent).toEqual([{ it: 'none' }]);
    },
  );

  // As the session source does on a withdrawal, and a page on a logout.
  it.each<[string, WalkerOS.User, WalkerOS.User, WalkerOS.User]>([
    [
      'consent was withdrawn',
      { device: 'd1', session: 's1' },
      { device: undefined, session: undefined },
      { device: 'd2', session: 's2' },
    ],
    ['the visitor logged out', { id: 'u1' }, { id: undefined }, { id: 'u2' }],
  ])(
    'an event from after %s gets no id of who comes next',
    async (_case, before, removed, next) => {
      const { collector, delivered } = await createTestFlow(records, {
        consent: { analytics: true },
      });
      await collector.command('consent', { analytics: true });
      await collector.command('user', before);
      await collector.command('consent', { analytics: false });
      await collector.command('user', removed);

      await collector.push({ name: 'page view' });
      await collector.push({ name: 'form submit', user: { hash: 'h' } });
      await collector.command('user', next);
      await collector.command('consent', { analytics: true });

      expect(delivered.map(({ user }) => user)).toEqual([{}, { hash: 'h' }]);
    },
  );

  it('delivers a list once that walker globals and the event both hold', async () => {
    const { collector, delivered } = await createTestFlow(records);
    const tests = [{ id: 'a' }];
    await collector.command('globals', { tests });

    await collector.push({ name: 'page view', globals: { tests } });

    expect(delivered[0].globals).toEqual({ tests: [{ id: 'a' }] });
  });

  it('delivers the event without what walker user and walker globals hold beside it', async () => {
    const { collector, delivered } = await createTestFlow(records);
    await collector.command('user', { id: 'u1', big: BigInt(1) });
    await collector.command('globals', { plan: 'pro', now: () => 1 });

    await collector.push({ name: 'page view' });
    await collector.push({ name: 'page view', user: { session: 's1' } });

    expect(delivered.map(({ user }) => user)).toEqual([
      { id: 'u1' },
      { id: 'u1', session: 's1' },
    ]);
    expect(delivered[0].globals).toStrictEqual({ plan: 'pro' });
  });

  // A destination adds the collector's user when it sends, not when the event
  // was pushed.
  it('delivers what walker user adds while the destination starts', async () => {
    const delivered: WalkerOS.Event[] = [];
    let ready: () => void = () => undefined;
    const { collector } = await startFlow({
      destinations: {
        slow: {
          code: {
            type: 'slow',
            config: {},
            init: () => new Promise<void>((resolve) => (ready = resolve)),
            push: (event) => void delivered.push(event),
          },
        },
      },
    });

    const pushed = collector.push({ name: 'page view' });
    await jest.advanceTimersByTimeAsync(0);
    void collector.command('user', { id: 'u1', big: BigInt(1) });
    await jest.advanceTimersByTimeAsync(0);
    ready();
    await pushed;

    expect(delivered.map(({ user }) => user)).toStrictEqual([{ id: 'u1' }]);
  });

  // A step removes a value with `undefined`, so the collector's own value of
  // that key must not take its place.
  it('keeps a value removed that the collector state holds', async () => {
    const redact: Transformer.Init = ({ config }) => ({
      type: 'redact',
      config,
      push: (event) => ({
        event: { ...event, user: { ...event.user, email: undefined } },
      }),
    });
    const { collector, delivered } = await createTestFlow(records, {
      next: 'redact',
      transformers: { redact: { code: redact } },
    });
    await collector.command('user', { id: 'u1', email: 'a@example.com' });
    await collector.command('globals', { plan: 'pro', region: 'eu' });

    await collector.push({ name: 'page view', globals: { plan: undefined } });

    expect(delivered[0].user).toEqual({ id: 'u1' });
    expect(delivered[0].globals).toEqual({ region: 'eu' });
  });

  it('gives null what a missing field gets, without a line', async () => {
    const { collector, delivered } = await createTestFlow(records);
    await collector.command('consent', { marketing: true });
    await collector.command('user', { id: 'u1' });
    await jest.advanceTimersByTimeAsync(2500);
    const nulls = Object.fromEntries(
      [
        'trigger',
        'entity',
        'action',
        'timing',
        'timestamp',
        'data',
        'context',
        'globals',
        'custom',
        'user',
        'nested',
        'consent',
        'id',
      ].map((field) => [field, null]),
    );

    await collector.push({ name: 'page view' });
    await collector.push(eventWith(nulls));

    const [missing, cleared] = delivered.map(({ id, source, ...rest }) => rest);
    expect(cleared).toEqual(missing);
    expect(cleared).toMatchObject({ timestamp: NOW + 2500, timing: 2.5 });
    expect(delivered[1].id).toMatch(/^[0-9a-f]{16}$/);
    expect(records).toEqual([]);
  });

  it.each<[keyof WalkerOS.Event, unknown, unknown]>([
    ['timestamp', 'yesterday', NOW + 2500],
    ['timestamp', NaN, NOW + 2500],
    ['timestamp', new Date('x'), NOW + 2500],
    ['timestamp', BigInt(NOW), NOW + 2500],
    ['timestamp', true, NOW + 2500],
    // Microseconds, and a year no store column holds.
    ['timestamp', NOW * 1000, NOW + 2500],
    ['timestamp', '1899-12-31T23:59:59.999Z', NOW + 2500],
    ['timestamp', String(NOW), NOW],
    ['timestamp', String(NOW * 1000), NOW + 2500],
    ['timing', '1.5', 1.5],
    ['timing', 'soon', 2.5],
    ['timing', ' ', 2.5],
    ['timing', Infinity, 2.5],
    ['trigger', { a: 1 }, ''],
    ['trigger', Infinity, ''],
    ['entity', { a: 1 }, 'page'],
    ['action', true, 'view'],
    ['name', 'page view\ud800', 'page view\ufffd'],
    ['trigger', '\udc00load', '\ufffdload'],
    ['entity', 'p\ud800', 'p\ufffd'],
    ['action', 'v\ud800', 'v\ufffd'],
    ['id', 'a\ud800b', 'a\ufffdb'],
  ])(
    'corrects %s %p and names the field once, never the value',
    async (field, value, corrected) => {
      const { collector, delivered } = await createTestFlow(records);
      await jest.advanceTimersByTimeAsync(2500);

      const result = await collector.push(eventWith({ [field]: value }));

      expect(result.ok).toBe(true);
      expect(delivered[0][field]).toEqual(corrected);
      expect(records).toEqual([
        {
          level: Level.WARN,
          message: `event ${field} corrected`,
          context: {
            step: 'collector',
            code: `${field}-corrected`,
            event: delivered[0].name,
          },
        },
      ]);
      expect(collector.status.failed).toBe(0);
    },
  );

  it.each<[keyof WalkerOS.Event, unknown, unknown]>([
    ['timestamp', '2023-11-14T22:13:20.000Z', '2023-11-14T22:13:20.000Z'],
    ['timestamp', '2026', '2026'],
    ['timestamp', 0, 0],
    ['timestamp', new Date(5), 5],
    ['timing', 0, 0],
    ['trigger', 7, 7],
    ['id', 'smile \ud83d\ude00', 'smile \ud83d\ude00'],
  ])('keeps %s %p as sent, without a line', async (field, value, arrived) => {
    const { collector, delivered } = await createTestFlow(records);

    await collector.push(eventWith({ [field]: value }));

    expect(delivered[0][field]).toBe(arrived);
    expect(records).toEqual([]);
  });
});
