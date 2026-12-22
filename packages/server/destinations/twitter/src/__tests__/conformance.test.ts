import type { Destination } from '@walkeros/core';
import path from 'path';
import { startFlow } from '@walkeros/collector';
import { conformance, runExamples } from '@walkeros/collector/dev';
import { createIngest, getEvent } from '@walkeros/core';
import { destinationTwitter } from '..';
import { examples, schemas } from '../dev';

const IP = '203.0.113.7';
const UA = 'Mozilla/5.0 (quickstart)';
const URL = 'https://www.example.com/';
const B = {
  source: { type: 'browser', platform: 'web', url: URL },
  consent: { marketing: true },
};
const SHA_JANE =
  '8c87b489ce35cf2e2f39f80e282cb2e804932a56a213983eeeb428407d43b52d';
const S = getEvent('order complete', B);
const E = getEvent('order complete', {
  ...B,
  user: { ...S.user, email: 'jane@example.com' },
});

describe('twitter conformance', () => {
  beforeEach(() => {
    jest.useRealTimers();
  });

  it('conforms', async () => {
    await conformance('destination', destinationTwitter, {
      profile: 'http',
      env: examples.env,
      examples: examples.step,
      schema: schemas.settings,
      settings: examples.minimal.settings,
      minimal: examples.minimal,
      root: path.join(__dirname, '..', '..'),
    });
  });

  it('skips an event no rule maps', async () => {
    const { unmappedEvent } = examples.step;
    await runExamples(
      'destination',
      destinationTwitter,
      { unmappedEvent },
      { settings: examples.minimal.settings, env: examples.env },
    );
  });

  it('fails a conversion X answers as not processed', async () => {
    const { notProcessed } = examples.step;
    await runExamples(
      'destination',
      destinationTwitter,
      { notProcessed },
      { settings: examples.minimal.settings, env: examples.env },
    );
  });

  it.each([
    [
      'an order with an email',
      E,
      {
        event_id: 'tw-o8z6j-o8z21',
        identifiers: [
          { hashed_email: SHA_JANE },
          { ip_address: IP },
          { user_agent: UA },
        ],
        value: '462',
        price_currency: 'EUR',
      },
    ],
  ])('the quick start sends %s as published', async (_, event, row) => {
    const sendServer = jest.fn(examples.env.push.sendServer);
    // As published: the minimal example's config is not typed for this package.
    const destinations: Destination.InitDestinations = {
      quickstart: {
        code: destinationTwitter,
        config: {
          ...examples.minimal.config,
          settings: examples.minimal.settings,
        },
        env: { ...examples.env.push, sendServer },
      },
    };
    const { collector } = await startFlow({ destinations });

    const result = await collector.push(event, {
      ingest: { ...createIngest('express'), ip: IP, userAgent: UA },
    });

    expect(result.ok).toBe(true);
    expect(sendServer).toHaveBeenCalledTimes(1);
    const [sent] = JSON.parse(String(sendServer.mock.calls[0][1])).conversions;
    expect(sent).toMatchObject(row);
  });
});
