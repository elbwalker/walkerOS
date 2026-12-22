import type { Destination } from '@walkeros/core';
import path from 'path';
import { startFlow } from '@walkeros/collector';
import { conformance, runExamples } from '@walkeros/collector/dev';
import { createIngest, getEvent } from '@walkeros/core';
import { destinationReddit } from '..';
import { examples, schemas } from '../dev';

const { settings } = examples.minimal;

const IP = '203.0.113.7';
const UA = 'Mozilla/5.0 (quickstart)';
const B = {
  source: { type: 'browser', platform: 'web', url: 'https://www.example.com/' },
  consent: { marketing: true },
};
const SHA_US3R =
  '273f9a3cb7d30a28b5e1a1040f4f0becae0bb574fab1f05e5653e78e93d2eb69';
const SHA_IP =
  'fec52565aa0cf18f57d7cf5b3ac728503b8992d2d6f7d46da1d1201090902b02';
const CLIENT = { ip_address: SHA_IP, user_agent: UA };

describe('reddit conformance', () => {
  beforeEach(() => {
    jest.useRealTimers();
  });

  it('conforms', async () => {
    await conformance('destination', destinationReddit, {
      profile: 'http',
      env: examples.env,
      examples: examples.step,
      schema: schemas.settings,
      settings,
      minimal: examples.minimal,
      root: path.join(__dirname, '..', '..'),
    });
  });

  it('fails an event Reddit did not process in its HTTP 200 body', async () => {
    const { notProcessed } = examples.step;
    await runExamples(
      'destination',
      destinationReddit,
      { notProcessed },
      { settings },
    );
  });

  it.each([
    [
      'a page view',
      getEvent('page view', {
        ...B,
        user: { device: 'c00k13', session: 's3ss10n' },
      }),
      { event_type: { tracking_type: 'PageVisit' } },
      CLIENT,
    ],
    [
      'an order',
      getEvent('order complete', B),
      {
        event_type: { tracking_type: 'Purchase' },
        event_metadata: { value_decimal: 462, currency: 'EUR' },
      },
      { ...CLIENT, external_id: SHA_US3R },
    ],
  ])('the quick start sends %s as published', async (_, event, row, user) => {
    const sendServer = jest.fn(examples.env.push.sendServer);
    // As published: the minimal example's config is not typed for this package.
    const destinations: Destination.InitDestinations = {
      quickstart: {
        code: destinationReddit,
        config: { ...examples.minimal.config, settings },
        env: { ...examples.env.push, sendServer },
      },
    };
    const { collector } = await startFlow({ destinations });

    const result = await collector.push(event, {
      ingest: { ...createIngest('express'), ip: IP, userAgent: UA },
    });

    expect(result.ok).toBe(true);
    expect(sendServer).toHaveBeenCalledTimes(1);
    const [sent] = JSON.parse(String(sendServer.mock.calls[0][1])).events;
    expect(sent).toMatchObject(row);
    expect(sent.user).toEqual(user);
  });
});
