import type { IncomingHttpHeaders, Server, ServerResponse } from 'node:http';
import { createServer } from 'node:http';
import { gunzipSync } from 'node:zlib';
import type { Logger, WalkerOS } from '@walkeros/core';
import { getEvent, isObject } from '@walkeros/core';
import { startFlow } from '@walkeros/collector';
import destination from '../';
import { deduplicationToken } from '../insert';
import type { Env, InitSettings, PartialConfig } from '../types';

// The real client on a real socket: what the server below records is what a
// proxy in front of ClickHouse receives. It listens on the loopback only, so
// no request leaves the machine.
jest.unmock('@clickhouse/client');

const token = 'proxy-token-example';

interface Received {
  method?: string;
  path: string;
  params: URLSearchParams;
  headers: IncomingHttpHeaders;
  body: string;
}

interface Proxy {
  url: string;
  received: Received[];
  close(): Promise<void>;
}

/** A stand-in for the ingest proxy that records each request and answers it. */
async function listen(
  answer: (response: ServerResponse, request: Received) => void,
) {
  const received: Received[] = [];
  const server: Server = createServer((request, response) => {
    const chunks: Buffer[] = [];
    request.on('data', (chunk: Buffer) => chunks.push(chunk));
    request.on('end', () => {
      const raw = Buffer.concat(chunks);
      const target = new URL(request.url ?? '/', 'http://127.0.0.1');
      const record: Received = {
        method: request.method,
        path: target.pathname,
        params: target.searchParams,
        headers: request.headers,
        body:
          request.headers['content-encoding'] === 'gzip'
            ? gunzipSync(raw).toString()
            : raw.toString(),
      };
      received.push(record);
      answer(response, record);
    });
  });

  await new Promise<void>((resolve) => {
    server.listen(0, '127.0.0.1', resolve);
  });

  const address = server.address();
  if (!address || typeof address === 'string')
    throw new Error('the server listens on a port');

  const proxy: Proxy = {
    url: `http://127.0.0.1:${address.port}/events`,
    received,
    close: () =>
      new Promise<void>((resolve) => {
        server.closeAllConnections();
        server.close(() => resolve());
      }),
  };

  return proxy;
}

function rowsOf(body: string): Record<string, unknown>[] {
  return body
    .split('\n')
    .filter((line) => line.length > 0)
    .map((line) => {
      const row: unknown = JSON.parse(line);
      if (!isObject(row)) throw new Error('a JSONEachRow line is an object');
      return row;
    });
}

describe('on the wire', () => {
  let proxy: Proxy | undefined;
  let errors: string[];
  // The line as a runner prints it: the message and its context.
  const handler: Logger.Handler = (_level, message, context) => {
    errors.push(`${message} ${JSON.stringify(context)}`);
  };

  beforeEach(() => {
    errors = [];
  });

  afterEach(async () => {
    await proxy?.close();
    proxy = undefined;
  });

  it('sends one batch to the path of the url, with the token as a Bearer header', async () => {
    proxy = await listen((response) => {
      response.writeHead(200).end();
    });
    const { collector, elb } = await startFlow({
      logger: { level: 'ERROR', handler },
      destinations: {
        clickhouse: {
          code: destination,
          config: {
            settings: { url: proxy.url },
            credentials: { token },
            batch: { size: 2 },
          },
        },
      },
    });

    await elb(getEvent('page view'));
    await elb(getEvent('product view'));
    await collector.command('shutdown');

    expect(proxy.received).toHaveLength(1);
    const [request] = proxy.received;
    const rows = rowsOf(request.body);

    expect(request).toMatchObject({ method: 'POST', path: '/events' });
    expect([...request.params.keys()].sort()).toEqual([
      'async_insert',
      'input_format_null_as_default',
      'input_format_skip_unknown_fields',
      'insert_deduplication_token',
      'query',
      'query_id',
    ]);
    expect(Object.fromEntries(request.params)).toMatchObject({
      query: 'INSERT INTO events FORMAT JSONEachRow',
      async_insert: '0',
      input_format_skip_unknown_fields: '0',
      input_format_null_as_default: '0',
      insert_deduplication_token: deduplicationToken(
        rows.map((row) => String(row.id)),
      ),
    });
    expect(request.headers.authorization).toBe(`Bearer ${token}`);
    expect(request.headers['content-encoding']).toBe('gzip');
    expect(rows.map((row) => row.name)).toEqual(['page view', 'product view']);
    expect(errors).toEqual([]);
  });

  // The proxy refuses before ClickHouse sees the request, so the answer
  // carries no ClickHouse code: the batch retries once as any codeless
  // failure does, and the ERROR line quotes the answer's first line.
  it("names a proxy's refusal by the first line of its answer", async () => {
    const refusal =
      'walkerOS data proxy refused the request: the token belongs to another route';
    proxy = await listen((response) => {
      response
        .writeHead(403, { 'Content-Type': 'text/plain' })
        .end(`${refusal}\nsecond line\n`);
    });
    const { collector, elb } = await startFlow({
      logger: { level: 'ERROR', handler },
      destinations: {
        clickhouse: {
          code: destination,
          config: { settings: { url: proxy.url }, credentials: { token } },
        },
      },
    });

    const result = await elb(getEvent('page view'));
    await collector.command('shutdown');

    expect(proxy.received).toHaveLength(2);
    expect(result.failed?.clickhouse?.reason).toMatchObject({
      message: `ClickHouse insert failed: ${refusal}`,
      retryable: true,
    });
    expect(errors).toEqual([expect.stringContaining(refusal)]);
    expect(errors.join('\n')).not.toContain('second line');
  });
});

/** The most bytes of JSON lines one insert carries. */
const LIMIT = 8_000_000;

/** A server out of memory, in the words the client reads the code from. */
function outOfMemory(response: ServerResponse) {
  response
    .writeHead(500, { 'X-ClickHouse-Exception-Code': '241' })
    .end(
      'Code: 241. DB::Exception: Memory limit (total) exceeded: would use 1.00 GiB. (MEMORY_LIMIT_EXCEEDED) (version 26.3.1.1)',
    );
}

// Both ways an insert leaves the destination: through the client, and signed
// by the host, which sends the request itself.
describe.each<[string, Partial<InitSettings>, Env]>([
  ['the client', {}, {}],
  [
    'a signed insert',
    { signed: true },
    { authorize: async () => ({ Signature: 'sig1=:stub:' }) },
  ],
])('a large batch through %s', (_name, settings, env) => {
  let proxy: Proxy | undefined;
  let errors: string[];
  const handler: Logger.Handler = (_level, message, context) => {
    errors.push(`${message} ${JSON.stringify(context)}`);
  };

  beforeEach(() => {
    errors = [];
  });

  afterEach(async () => {
    await proxy?.close();
    proxy = undefined;
  });

  /** The events as one flushed batch of a real collector, then shutdown. */
  async function flush(
    { url }: Proxy,
    events: WalkerOS.DeepPartialEvent[],
    config: PartialConfig = {},
  ) {
    const { collector, elb } = await startFlow({
      logger: { level: 'ERROR', handler },
      destinations: {
        clickhouse: {
          code: destination,
          config: { settings: { url, ...settings }, batch: 100, ...config },
          env,
        },
      },
    });
    for (const event of events) await elb(event);
    await collector.command('flush');
    const { count, failed } = collector.status.destinations.clickhouse;
    const dlq = (collector.destinations.clickhouse.dlq ?? []).map(
      ([event]) => event.id,
    );
    const { breakers } = collector.status;
    await collector.command('shutdown');
    return { count, failed, dlq, breakers };
  }

  /** An event with `size` bytes of text in its row beside the usual columns. */
  const sized = (id: string, size: number): WalkerOS.DeepPartialEvent =>
    getEvent('page view', { id, data: { text: 'x'.repeat(size) } });

  /** The event ids of each insert; the inserts of a batch arrive in any order. */
  const idsOf = ({ received }: Proxy) =>
    received.map(({ body }) => rowsOf(body).map((row) => row.id)).sort();

  const tokenOf = ({ params }: Received) =>
    params.get('insert_deduplication_token');

  // Rows of one column: a line is its text and nine bytes more. The text takes
  // two bytes a letter, so counted in letters both batches would fit one insert.
  it.each([
    ['one insert at the limit', 0, [LIMIT]],
    ['two inserts one byte over it', 1, [LIMIT / 2, LIMIT / 2 + 1]],
  ])('goes out as %s', async (_case, over, sizes) => {
    proxy = await listen((response) => response.writeHead(200).end());
    const text = `x${'\u00fc'.repeat((LIMIT / 2 - 10) / 2)}`;

    const { count, failed } = await flush(
      proxy,
      [text, text + 'x'.repeat(over)].map((value) => ({
        name: 'page view',
        data: { value },
      })),
      { data: { map: { t: 'data.value' } } },
    );

    const sent = proxy.received.map(({ body }) => Buffer.byteLength(body));
    expect(sent.sort()).toEqual(sizes);
    expect(new Set(proxy.received.map(tokenOf)).size).toBe(sizes.length);
    expect({ count, failed, errors }).toEqual({
      count: 2,
      failed: 0,
      errors: [],
    });
  });

  it('keeps the rows in entry order', async () => {
    proxy = await listen((response) => response.writeHead(200).end());

    const { count } = await flush(proxy, [
      sized('evt-a', 5_000_000),
      sized('evt-b', 5_000_000),
      sized('evt-c', 1_000),
      sized('evt-d', 1_000),
    ]);

    expect(idsOf(proxy)).toEqual([['evt-a'], ['evt-b', 'evt-c', 'evt-d']]);
    expect(count).toBe(4);
  });

  // The server skips a repeated token and answers success, so two inserts of
  // one batch that shared a token would lose the second unseen.
  it('gives two inserts of the same event ids their own tokens', async () => {
    proxy = await listen((response) => response.writeHead(200).end());

    await flush(proxy, [sized('evt-a', 5_000_000), sized('evt-a', 5_000_000)]);

    expect(idsOf(proxy)).toEqual([['evt-a'], ['evt-a']]);
    const [first, second] = proxy.received.map(tokenOf);
    expect(first).not.toBe(second);
  });

  it('retries only the insert refused for memory, with its token', async () => {
    let refused = 0;
    proxy = await listen((response, { body }) => {
      if (rowsOf(body)[0].id !== 'evt-b' || refused) {
        response.writeHead(200).end();
        return;
      }
      refused += 1;
      outOfMemory(response);
    });

    const { count, failed } = await flush(proxy, [
      sized('evt-a', 5_000_000),
      sized('evt-b', 5_000_000),
    ]);

    expect(idsOf(proxy)).toEqual([['evt-a'], ['evt-b'], ['evt-b']]);
    const tokens = proxy.received
      .filter(({ body }) => rowsOf(body)[0].id === 'evt-b')
      .map(tokenOf);
    expect(tokens[0]).toBe(tokens[1]);
    expect({ count, failed, errors }).toEqual({
      count: 2,
      failed: 0,
      errors: [],
    });
  });

  // The data server's door takes 8 MiB, so an event above it is refused every
  // time. The silent rule and the mapping without a value come first: they
  // have no row, and the failure still names the right event.
  it('loses an event the server never takes, and only that one', async () => {
    proxy = await listen((response, { body }) => {
      const status = Buffer.byteLength(body) > 8 * 1024 * 1024 ? 413 : 200;
      response.writeHead(status).end();
    });

    const { count, failed, dlq } = await flush(
      proxy,
      [
        { name: 'ping check', id: 'evt-silent' },
        { name: 'note add', id: 'evt-no-row' },
        sized('evt-a', 1_000),
        sized('evt-large', 9_000_000),
        sized('evt-b', 1_000),
      ],
      {
        mapping: {
          ping: { check: { silent: true } },
          note: { add: { data: 'data.missing' } },
        },
      },
    );

    expect(dlq).toEqual(['evt-large']);
    expect({ count, failed }).toEqual({ count: 4, failed: 1 });
    expect(errors).toEqual([
      expect.stringMatching(
        /^Push batch partial failure: 1 of 5 entries failed .*ClickHouse insert failed/,
      ),
    ]);
  });

  // Nothing landed: the batch fails as a whole and counts on the breaker, a
  // silent entry in it changes nothing.
  it('fails the whole batch when no insert lands', async () => {
    proxy = await listen(outOfMemory);

    const { count, failed, dlq, breakers } = await flush(
      proxy,
      [
        { name: 'ping check', id: 'evt-silent' },
        sized('evt-a', 5_000_000),
        sized('evt-b', 5_000_000),
      ],
      { mapping: { ping: { check: { silent: true } } }, breaker: 1 },
    );

    expect(idsOf(proxy)).toEqual([['evt-a'], ['evt-a'], ['evt-b'], ['evt-b']]);
    expect(dlq).toEqual(['evt-silent', 'evt-a', 'evt-b']);
    expect({ count, failed }).toEqual({ count: 0, failed: 3 });
    expect(errors).toEqual([
      expect.stringMatching(
        /^Push batch failed .*ClickHouse insert failed \(code 241\)/,
      ),
    ]);
    expect(Object.values(breakers)).toEqual([
      expect.objectContaining({ state: 'open' }),
    ]);
  });
});
