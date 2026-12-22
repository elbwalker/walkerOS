import type { Destination } from '@walkeros/core';
import path from 'path';
import { startFlow } from '@walkeros/collector';
import { conformance, runExamples } from '@walkeros/collector/dev';
import { createIngest, getEvent } from '@walkeros/core';
import { destinationTikTok } from '..';
import { examples, schemas } from '../dev';

const { settings } = examples.minimal;

const IP = '203.0.113.7';
const UA = 'Mozilla/5.0 (quickstart)';
const URL = 'https://www.example.com/';
const B = {
  source: { type: 'browser', platform: 'web', url: URL },
  consent: { marketing: true },
};
const SHA_US3R =
  '273f9a3cb7d30a28b5e1a1040f4f0becae0bb574fab1f05e5653e78e93d2eb69';

describe('tiktok conformance', () => {
  beforeEach(() => {
    jest.useRealTimers();
  });

  it('conforms', async () => {
    await conformance('destination', destinationTikTok, {
      profile: 'http',
      env: examples.env,
      examples: examples.step,
      schema: schemas.settings,
      settings,
      minimal: examples.minimal,
      root: path.join(__dirname, '..', '..'),
    });
  });

  it('reads the code of a TikTok answer, whatever its HTTP status', async () => {
    const { rejectedEvent, busy, rateLimited, qpsLimited } = examples.step;
    await runExamples(
      'destination',
      destinationTikTok,
      { rejectedEvent, busy, rateLimited, qpsLimited },
      { settings },
    );
  });

  it.each([
    [
      'an order',
      getEvent('order complete', B),
      {
        event: 'Purchase',
        page: { url: URL },
        properties: { value: 462, currency: 'EUR', order_id: '0rd3r1d' },
      },
      { external_id: SHA_US3R, ip: IP, user_agent: UA },
    ],
  ])('the quick start sends %s as published', async (_, event, row, user) => {
    const sendServer = jest.fn(examples.env.push.sendServer);
    // As published: the minimal example's config is not typed for this package.
    const destinations: Destination.InitDestinations = {
      quickstart: {
        code: destinationTikTok,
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
    const [sent] = JSON.parse(String(sendServer.mock.calls[0][1])).data;
    expect(sent).toMatchObject(row);
    expect(sent.user).toEqual(user);
  });
});
