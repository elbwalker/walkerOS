import { startFlow } from '@walkeros/collector';
import type { WalkerOS } from '@walkeros/core';
import { createEvent, getEvent } from '@walkeros/core';
import { destinationAmplitude } from '..';
import { examples } from '../dev';

describe('amplitude quick start', () => {
  // The SDK leaves its own flush timer after an explicit flush.
  beforeEach(() => jest.useFakeTimers({ advanceTimers: true }));
  afterEach(() => {
    jest.clearAllTimers();
    jest.useRealTimers();
    jest.restoreAllMocks();
  });

  it.each<
    [
      string,
      WalkerOS.Event,
      number,
      Record<string, unknown>,
      Record<string, unknown>,
      { count: number; failed: number },
    ]
  >([
    [
      'sends user.id and user.device as the ids',
      getEvent('page view', {
        id: 'ev1700000104',
        user: { id: 'us3r-1d', device: 'c00k13' },
      }),
      200,
      {
        code: 200,
        server_upload_time: 1793817970568,
        payload_size_bytes: 239,
        events_ingested: 1,
      },
      { user_id: 'us3r-1d', device_id: 'c00k13' },
      { count: 1, failed: 0 },
    ],
    [
      'without ids fails on the answer 400',
      createEvent({ name: 'page view', user: {} }),
      400,
      {
        code: 400,
        error: 'Request missing required field',
        events_with_missing_fields: { event_type: [0] },
        events_with_invalid_fields: { time: [1] },
      },
      {},
      { count: 0, failed: 1 },
    ],
  ])('the quick start %s', async (_name, event, status, answer, ids, sent) => {
    const fetch = jest
      .spyOn(globalThis, 'fetch')
      .mockResolvedValue(new Response(JSON.stringify(answer), { status }));
    const { collector } = await startFlow({
      logger: { level: 'ERROR', handler: () => undefined },
      destinations: {
        amplitude: {
          code: destinationAmplitude,
          config: { settings: examples.minimal.settings },
        },
      },
    });

    await collector.push(event);
    await collector.command('flush');

    expect(fetch).toHaveBeenCalledTimes(1);
    const [url, init] = fetch.mock.calls[0];
    expect(url).toBe('https://api2.amplitude.com/2/httpapi');
    const body = JSON.parse(String(init?.body));
    expect(body.api_key).toBe('test-api-key');
    const [sentEvent] = body.events;
    expect(sentEvent.event_type).toBe('page view');
    expect({
      user_id: sentEvent.user_id,
      device_id: sentEvent.device_id,
    }).toEqual(ids);
    const { count, failed } = collector.status.destinations.amplitude;
    expect({ count, failed }).toEqual(sent);

    await collector.command('shutdown');
  });
});
