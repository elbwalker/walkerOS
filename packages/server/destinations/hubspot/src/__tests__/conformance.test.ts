import type { Destination } from '@walkeros/core';
import path from 'path';
import { startFlow } from '@walkeros/collector';
import { conformance, runExamples } from '@walkeros/collector/dev';
import { getEvent } from '@walkeros/core';
import { destinationHubspot } from '..';
import { examples, schemas } from '../dev';
import type { HubSpotEventRequest } from '../types';

const URL = 'https://www.example.com/';
const B = {
  source: { type: 'browser', platform: 'web', url: URL },
  consent: { marketing: true },
};
const S = getEvent('order complete', B);
const E = getEvent('order complete', {
  ...B,
  user: { ...S.user, email: 'jane@example.com' },
});
const PAGE = getEvent('page view', {
  ...B,
  user: { email: 'jane@example.com' },
});

// The runs without env load the SDK: keep it a local stand-in.
jest.mock('@hubspot/api-client', () => ({
  __esModule: true,
  Client: class {
    events = {
      send: {
        basicApi: { send: () => Promise.resolve() },
        batchApi: { send: () => Promise.resolve() },
      },
    };
    crm = { contacts: { basicApi: { update: () => Promise.resolve() } } };
  },
}));

describe('hubspot conformance', () => {
  beforeEach(() => {
    jest.useRealTimers();
  });

  it('conforms', async () => {
    await conformance('destination', destinationHubspot, {
      profile: 'sdk-env',
      examples: examples.step,
      schema: schemas.settings,
      settings: examples.minimal.settings,
      env: { push: examples.env.push, simulation: examples.env.simulation },
      minimal: examples.minimal,
      root: path.join(__dirname, '..', '..'),
      pending: [
        { item: 1, example: 'defaultEvent' },
        { item: 1, example: 'defaultProperties' },
        { item: 1, example: 'destinationIdentify' },
        { item: 1, example: 'mappedEventName' },
        { item: 1, example: 'objectIdAssociation' },
        { item: 1, example: 'userLoginIdentify' },
      ],
    });
  });

  it('sends nothing for a silent identify rule that finds no email', async () => {
    const { userLoginWithoutEmail } = examples.step;
    await runExamples(
      'destination',
      destinationHubspot,
      { userLoginWithoutEmail },
      {
        settings: {
          accessToken: 'pat-test-xxx',
          eventNamePrefix: 'pe12345678_',
        },
        env: { push: examples.env.push, simulation: examples.env.simulation },
      },
    );
  });

  it.each([
    [
      'an order with an email',
      E,
      [
        {
          eventName: 'YOUR_EVENT_NAME_PREFIXorder_complete',
          email: 'jane@example.com',
          properties: {},
        },
      ],
    ],
    ['no page view', PAGE, []],
  ])('the quick start sends %s as published', async (_, event, rows) => {
    const send = jest.fn((_request: HubSpotEventRequest) => Promise.resolve());
    const { client } = examples.env.push;
    if (!client) throw new Error('examples.env.push has no client');
    // As published: the minimal example's config is not typed for this package.
    const destinations: Destination.InitDestinations = {
      quickstart: {
        code: destinationHubspot,
        config: {
          ...examples.minimal.config,
          settings: examples.minimal.settings,
        },
        env: {
          client: {
            ...client,
            events: { send: { ...client.events.send, basicApi: { send } } },
          },
        },
      },
    };
    const { collector } = await startFlow({ destinations });

    const result = await collector.push(event);

    expect(result.ok).toBe(true);
    expect(send.mock.calls.map(([request]) => request)).toMatchObject(rows);
  });
});
