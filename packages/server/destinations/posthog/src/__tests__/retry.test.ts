import { startFlow } from '@walkeros/collector';
import type { WalkerOS } from '@walkeros/core';
import { createEvent, isArray, isObject } from '@walkeros/core';
import { destinationPostHog } from '..';

/**
 * PostHog's endpoint behind the real SDK: each request gets the next answer,
 * a status or no answer at all (the request then ends when the SDK aborts
 * it).
 */
function endpoint(answers: Array<number | 'never'>) {
  let requests = 0;
  const bodies: unknown[] = [];
  jest.spyOn(globalThis, 'fetch').mockImplementation((_url, init) => {
    const answer = answers[Math.min(requests, answers.length - 1)];
    requests++;
    bodies.push(JSON.parse(String(init?.body)));
    if (answer === 'never')
      return new Promise((_resolve, reject) =>
        init?.signal?.addEventListener('abort', () =>
          reject(init.signal?.reason),
        ),
      );
    return Promise.resolve(new Response('{}', { status: answer }));
  });
  return {
    requests: () => requests,
    /** The events request n (from 1) carried. */
    batch: (n: number): Array<Record<string, unknown>> => {
      const body = bodies[n - 1];
      const batch: unknown = isObject(body) ? body.batch : undefined;
      return isArray(batch) ? batch.filter(isObject) : [];
    },
  };
}

/** Run fake time until the promise settles; answers how long it took. */
async function settle<T>(
  promise: Promise<T>,
): Promise<{ value: T; ms: number }> {
  const started = Date.now();
  let done = false;
  promise.then(
    () => (done = true),
    () => (done = true),
  );
  for (let step = 0; !done && step < 1000; step++)
    await jest.advanceTimersByTimeAsync(50);
  return { value: await promise, ms: Date.now() - started };
}

async function flowWith(timeout?: number) {
  const { collector } = await startFlow({
    logger: { level: 'ERROR', handler: () => undefined },
    destinations: {
      posthog: {
        code: destinationPostHog,
        config: {
          // Uncompressed, so no zlib work runs outside the fake clock.
          settings: { apiKey: 'k', disableCompression: true },
          batch: undefined,
          timeout,
        },
      },
    },
  });
  return collector;
}

describe('posthog retry within config.timeout', () => {
  beforeEach(() => jest.useFakeTimers());
  afterEach(() => {
    jest.useRealTimers();
    jest.restoreAllMocks();
  });

  it('delivers once PostHog answers after two 503s, within the timeout', async () => {
    const vendor = endpoint([503, 503, 200]);
    const collector = await flowWith();

    const { value: result, ms } = await settle(
      collector.push(createEvent({ name: 'product view' })),
    );

    expect(result.ok).toBe(true);
    expect(vendor.requests()).toBe(3);
    expect(ms).toBeLessThan(10_000);
  });

  it('fails timeout once when PostHog never answers, before the race, and the SDK sends the events with its next flush', async () => {
    const vendor = endpoint(['never', 'never', 'never', 200]);
    const collector = await flowWith();

    const { value: result, ms } = await settle(
      collector.push(createEvent({ name: 'product view', id: 'ev1700000130' })),
    );

    // The SDK's own timeout, not the collector's race: the package's message.
    expect(result.failed?.posthog?.reason).toEqual({
      code: 'timeout',
      retryable: true,
      message:
        'PostHog send failed: no answer, the SDK sends these events again with its next flush',
    });
    expect(collector.status.destinations.posthog.failed).toBe(1);
    // Three requests of 2.5 s, 1 s apart, end before 10 s.
    expect(vendor.requests()).toBe(3);
    expect(ms).toBeLessThan(10_000);

    const { value: next } = await settle(
      collector.push(createEvent({ name: 'product view', id: 'ev1700000131' })),
    );

    expect(next.ok).toBe(true);
    const [first] = vendor.batch(1);
    expect(vendor.batch(4)).toContainEqual(
      expect.objectContaining({
        uuid: first.uuid,
        timestamp: first.timestamp,
      }),
    );
  });

  // posthog-node retries every refusal but a 413 within its retry count.
  it.each([
    [400, 3, false],
    [401, 3, false],
    [413, 1, false],
    [503, 3, true],
  ])(
    'reports a %i answer with its status after %i request(s), retryable %s',
    async (status, requests, retryable) => {
      const vendor = endpoint([status]);
      const collector = await flowWith();

      const { value: result } = await settle(
        collector.push(createEvent({ name: 'product view' })),
      );

      expect(result.failed?.posthog?.reason).toEqual({
        code: 'transport',
        status,
        retryable,
        message: 'PostHog send failed',
      });
      expect(vendor.requests()).toBe(requests);
    },
  );
});

describe('posthog consent revocation', () => {
  afterEach(() => jest.restoreAllMocks());

  // B5's rule: an event without its own consent follows the collector's
  // state; one with its own is judged by the state it was admitted with.
  it.each<[string, WalkerOS.Consent | undefined, number]>([
    ['without their own consent', undefined, 0],
    ['with their own analytics consent', { analytics: true }, 2],
  ])(
    'a revocation and the events still in the batch: %s',
    async (_name, consent, sent) => {
      const vendor = endpoint([200]);
      const { collector, elb } = await startFlow({
        logger: { level: 'ERROR', handler: () => undefined },
        destinations: {
          posthog: {
            code: destinationPostHog,
            config: {
              settings: { apiKey: 'k', disableCompression: true },
              consent: { analytics: true },
            },
          },
        },
      });

      await elb('walker consent', { analytics: true });
      for (const id of ['a', 'b'])
        await elb({
          name: 'product view',
          data: { id },
          ...(consent ? { consent } : {}),
        });
      await elb('walker consent', { analytics: false });
      await elb('walker flush');

      const captured = Array.from({ length: vendor.requests() }, (_, n) =>
        vendor.batch(n + 1),
      ).flat();
      expect(captured.filter((m) => m.event === 'product view')).toHaveLength(
        sent,
      );
      expect(collector.status.destinations.posthog.count).toBe(sent);

      await collector.command('shutdown');
    },
  );
});
