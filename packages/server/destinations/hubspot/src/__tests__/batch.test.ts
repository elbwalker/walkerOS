import { startFlow } from '@walkeros/collector';
import { createEvent } from '@walkeros/core';
import { destinationHubspot } from '..';
import type { HubSpotClientMock, HubSpotEventRequest } from '../types';
import { flowWith, recording } from './support';

function clientRecording(batches: HubSpotEventRequest[][]): HubSpotClientMock {
  return {
    events: {
      send: {
        basicApi: { send: () => Promise.resolve() },
        batchApi: {
          send: async ({ inputs }) => {
            batches.push(inputs);
          },
        },
      },
    },
    crm: { contacts: { basicApi: { update: () => Promise.resolve() } } },
  };
}

describe('hubspot config.batch', () => {
  it('sends a flushed batch through the batch API and fails only the entry it cannot send', async () => {
    const batches: HubSpotEventRequest[][] = [];
    const { collector } = await startFlow({
      logger: { level: 'ERROR', handler: () => undefined },
      destinations: {
        hubspot: {
          code: destinationHubspot,
          config: {
            settings: { accessToken: 'pat', eventNamePrefix: 'pe1_' },
            batch: { size: 10, wait: 60_000 },
          },
          env: { client: clientRecording(batches) },
        },
      },
    });

    for (const user of [{ email: 'a@x.com' }, {}, { email: 'b@x.com' }])
      await collector.push(createEvent({ name: 'page view', user }));
    const flushed = await collector.command('flush');

    expect(batches).toHaveLength(1);
    expect(batches[0].map(({ email }) => email)).toEqual([
      'a@x.com',
      'b@x.com',
    ]);
    expect(flushed.ok).toBe(false);
    const status = collector.status.destinations.hubspot;
    expect(status.count).toBe(2);
    expect(status.failed).toBe(1);
    expect(collector.destinations.hubspot.dlq).toHaveLength(1);

    await collector.command('shutdown');
  });
});

describe('hubspot mapped data', () => {
  it('sends each batched event with its own mapped data', async () => {
    const { calls, client } = recording();
    const { collector } = await flowWith(
      {
        batch: { size: 10, wait: 60_000 },
        mapping: {
          order: { complete: { data: { map: { order_id: 'data.id' } } } },
        },
      },
      client,
    );

    const user = { email: 'a@x.com' };
    for (const id of ['ord-1', 'ord-2'])
      await collector.push(
        createEvent({ name: 'order complete', user, data: { id } }),
      );
    await collector.command('flush');

    expect(calls).toEqual([
      [
        'batch',
        expect.objectContaining({ properties: { order_id: 'ord-1' } }),
        expect.objectContaining({ properties: { order_id: 'ord-2' } }),
      ],
    ]);
  });
});

describe('hubspot declared skips', () => {
  it('says at DEBUG which mapping a declared skip found nothing for', async () => {
    const lines: Array<[string, unknown]> = [];
    const { collector } = await startFlow({
      logger: {
        level: 'DEBUG',
        handler: (_level, message, context) => lines.push([message, context]),
      },
      destinations: {
        hubspot: {
          code: destinationHubspot,
          config: {
            settings: { accessToken: 'pat', eventNamePrefix: 'pe1_' },
            batch: undefined,
            mapping: {
              user: {
                login: {
                  silent: true,
                  settings: { identify: { map: { email: 'data.email' } } },
                },
              },
            },
          },
          env: { client: clientRecording([]) },
        },
      },
    });

    await collector.push(
      createEvent({
        name: 'user login',
        user: { email: 'a@x.com' },
        data: {},
      }),
    );

    expect(
      lines.filter(([message]) => message.includes('resolved to nothing')),
    ).toEqual([
      [
        'HubSpot skipped identify: identify resolved to nothing',
        expect.objectContaining({ event: 'user login' }),
      ],
    ]);

    await collector.command('shutdown');
  });
});
