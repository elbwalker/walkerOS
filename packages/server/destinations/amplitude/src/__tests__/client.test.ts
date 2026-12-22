import { startFlow } from '@walkeros/collector';
import type { WalkerOS } from '@walkeros/core';
import { getEvent } from '@walkeros/core';
import { destinationAmplitude } from '..';

/** Amplitude's endpoint: every event of a request ingested. */
function amplitude() {
  return jest
    .spyOn(globalThis, 'fetch')
    .mockImplementation(async (_url, init) => {
      const { events } = JSON.parse(String(init?.body));
      return new Response(
        JSON.stringify({ code: 200, events_ingested: events.length }),
        { status: 200 },
      );
    });
}

/** The request bodies the real SDK sent. */
function bodies(fetch: ReturnType<typeof amplitude>) {
  return fetch.mock.calls.map(([, init]) => JSON.parse(String(init?.body)));
}

describe('amplitude client per destination', () => {
  // The SDK leaves its own flush timer after an explicit flush.
  beforeEach(() => jest.useFakeTimers({ advanceTimers: true }));
  afterEach(() => {
    jest.clearAllTimers();
    jest.useRealTimers();
    jest.restoreAllMocks();
  });

  it('two destinations send with their own apiKey', async () => {
    const fetch = amplitude();
    const { collector } = await startFlow({
      logger: { level: 'ERROR', handler: () => undefined },
      destinations: {
        a: {
          code: destinationAmplitude,
          config: {
            settings: { apiKey: 'key-a', logLevel: 0 },
            batch: undefined,
          },
        },
        b: {
          code: destinationAmplitude,
          config: {
            settings: { apiKey: 'key-b', logLevel: 0 },
            batch: undefined,
          },
        },
      },
    });

    await collector.push(getEvent('page view'));

    const sent = bodies(fetch);
    expect(sent.map((body) => body.api_key).sort()).toEqual(['key-a', 'key-b']);
    expect(sent.map((body) => body.events.length)).toEqual([1, 1]);

    await collector.command('shutdown');
  });

  it.each<[string, WalkerOS.Consent | undefined, number]>([
    ['pushes without their own consent', undefined, 0],
    ['pushes carrying their own consent', { analytics: true }, 2],
  ])(
    'a revocation and the events still in the batch: %s',
    async (_name, consent, tracked) => {
      const fetch = amplitude();
      const { collector, elb } = await startFlow({
        logger: { level: 'ERROR', handler: () => undefined },
        destinations: {
          amplitude: {
            code: destinationAmplitude,
            config: {
              consent: { analytics: true },
              settings: { apiKey: 'k', logLevel: 0 },
            },
          },
        },
      });

      await elb('walker consent', { analytics: true });
      for (const id of ['p1', 'p2'])
        await elb({
          name: 'page view',
          data: { id },
          user: { id: 'us3r-1d', device: 'c00k13' },
          ...(consent ? { consent } : {}),
        });
      await elb('walker consent', { analytics: false });
      await collector.command('flush');

      const events = bodies(fetch).flatMap((body) => body.events);
      expect(events).toHaveLength(tracked);
      const { count, failed } = collector.status.destinations.amplitude;
      expect({ count, failed }).toEqual({ count: tracked, failed: 0 });

      await collector.command('shutdown');
    },
  );
});
