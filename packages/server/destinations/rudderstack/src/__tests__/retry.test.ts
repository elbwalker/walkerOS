import type { Server } from 'http';
import { createServer } from 'http';
import { gunzipSync } from 'zlib';
import { startFlow } from '@walkeros/collector';
import { createEvent, Level } from '@walkeros/core';
import { destinationRudderStack } from '..';

/**
 * RudderStack's data plane behind the real SDK, on a local port: each
 * request gets the next answer, a status or no answer at all, or the answer
 * for its body's size. Real timers: axios bounds a request with the socket's
 * own timer, which fake timers do not drive, so a short config.timeout keeps
 * the run fast.
 */
async function dataPlane(
  answers: Array<number | 'never'> | ((bytes: number) => number),
) {
  let requests = 0;
  const server: Server = createServer((req, res) => {
    const chunks: Buffer[] = [];
    req.on('data', (chunk: Buffer) => chunks.push(chunk));
    req.on('end', () => {
      const body = Buffer.concat(chunks);
      const bytes = (
        req.headers['content-encoding'] === 'gzip' ? gunzipSync(body) : body
      ).length;
      const answer =
        typeof answers === 'function'
          ? answers(bytes)
          : answers[Math.min(requests, answers.length - 1)];
      requests++;
      if (answer !== 'never') res.writeHead(answer).end('{}');
    });
  });
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const address = server.address();
  const port = typeof address === 'object' && address ? address.port : 0;
  return {
    url: `http://127.0.0.1:${port}`,
    requests: () => requests,
    close: () => {
      server.closeAllConnections();
      return new Promise<void>((resolve) => server.close(() => resolve()));
    },
  };
}

/** 200 ms per request, two retries 80 ms apart: 760 ms at worst. */
const TIMEOUT = 800;

async function flowWith(dataPlaneUrl: string) {
  const { collector } = await startFlow({
    logger: { level: 'ERROR', handler: () => undefined },
    destinations: {
      rudderstack: {
        code: destinationRudderStack,
        config: {
          settings: { writeKey: 'w', dataPlaneUrl },
          batch: undefined,
          timeout: TIMEOUT,
        },
      },
    },
  });
  return collector;
}

/** Every console method spied on, writing nothing; counts their calls. */
function consoleSpies() {
  const spies = (['log', 'info', 'warn', 'error', 'debug'] as const).map(
    (method) => jest.spyOn(console, method).mockImplementation(() => undefined),
  );
  return {
    calls: () => spies.reduce((sum, spy) => sum + spy.mock.calls.length, 0),
  };
}

describe('rudderstack retry within config.timeout', () => {
  afterEach(() => jest.restoreAllMocks());

  it('delivers once RudderStack answers after two 503s, within the timeout', async () => {
    const plane = await dataPlane([503, 503, 200]);
    const collector = await flowWith(plane.url);

    const result = await collector.push(createEvent({ name: 'product view' }));

    // The collector races the push against config.timeout, so ok means the
    // SDK's retries landed inside it; a wall clock here would also time the
    // collector and the test runner.
    expect(result.ok).toBe(true);
    expect(plane.requests()).toBe(3);
    await collector.command('shutdown');
    await plane.close();
  });

  it.each([
    [400, 1, false],
    [401, 1, false],
    [404, 1, false],
    [413, 1, false],
    [500, 3, true],
  ])(
    'fails a %i answer with its status, after %i request(s), retryable %s, and writes nothing to the console',
    async (status, requests, retryable) => {
      const console = consoleSpies();
      const plane = await dataPlane([status]);
      const collector = await flowWith(plane.url);

      const result = await collector.push(
        createEvent({ name: 'product view' }),
      );

      expect(result.failed?.rudderstack?.reason).toMatchObject({
        code: 'transport',
        status,
        retryable,
      });
      expect(plane.requests()).toBe(requests);
      expect(console.calls()).toBe(0);
      await collector.command('shutdown');
      await plane.close();
    },
  );

  it('sends a call over 32 KB in a request of its own, with one WARN and nothing on the console', async () => {
    const console = consoleSpies();
    // RudderStack refuses a request with a call over 32 KB as a whole.
    const plane = await dataPlane((bytes) => (bytes > 32 * 1024 ? 400 : 200));
    const warns: string[] = [];
    const { collector } = await startFlow({
      logger: {
        level: 'WARN',
        handler: (level, message) => {
          if (level === Level.WARN) warns.push(message);
        },
      },
      destinations: {
        rudderstack: {
          code: destinationRudderStack,
          config: {
            settings: { writeKey: 'w', dataPlaneUrl: plane.url },
            timeout: TIMEOUT,
          },
        },
      },
    });

    for (const id of ['a', 'x'.repeat(33 * 1024), 'b'])
      await collector.push(createEvent({ name: 'product view', user: { id } }));
    const flushed = await collector.command('flush');

    const status = collector.status.destinations.rudderstack;
    expect(status.count).toBe(2);
    expect(status.failed).toBe(1);
    expect(flushed.failed?.rudderstack?.reason).toMatchObject({
      code: 'transport',
      status: 400,
      retryable: false,
    });
    expect(warns).toEqual([
      expect.stringMatching(/^RudderStack call over 32 KB/),
    ]);
    expect(console.calls()).toBe(0);
    await collector.command('shutdown');
    await plane.close();
  });

  it('fails timeout once when RudderStack never answers, before the race', async () => {
    const plane = await dataPlane(['never']);
    const collector = await flowWith(plane.url);

    const result = await collector.push(createEvent({ name: 'product view' }));

    // The SDK's own timeout, not the collector's race: the package's message.
    expect(result.failed?.rudderstack?.reason).toMatchObject({
      code: 'timeout',
      message: 'RudderStack track failed',
    });
    expect(collector.status.destinations.rudderstack.failed).toBe(1);
    await plane.close();
  });
});
