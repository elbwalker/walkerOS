import type { Destination } from '@walkeros/core';
import path from 'path';
import { startFlow } from '@walkeros/collector';
import { conformance, runExamples } from '@walkeros/collector/dev';
import { createIngest, getEvent } from '@walkeros/core';
import { destinationGravity } from '..';
import { examples, schemas } from '../dev';

const { settings } = examples.minimal;

const IP = '203.0.113.7';
const UA = 'Mozilla/5.0 (quickstart)';
const URL = 'https://www.example.com/';
const B = {
  source: { type: 'browser', platform: 'web', url: URL },
  consent: { marketing: true },
};

describe('gravity conformance', () => {
  beforeEach(() => {
    jest.useRealTimers();
  });

  it('conforms', async () => {
    await conformance('destination', destinationGravity, {
      profile: 'http',
      env: examples.env,
      examples: examples.step,
      schema: schemas.settings,
      settings,
      minimal: examples.minimal,
      root: path.join(__dirname, '..', '..'),
    });
  });

  it('runs every example on a real collector', async () => {
    // A 200 answer with a rejection is answered at the fetch boundary.
    const { rejected, ...others } = examples.step;
    await runExamples('destination', destinationGravity, others, {
      settings,
      env: examples.env,
    });
    await runExamples(
      'destination',
      destinationGravity,
      { rejected },
      {
        settings,
      },
    );
  });

  it.each([
    [
      'an order',
      getEvent('order complete', B),
      {
        event_name: 'Purchase',
        action_source: 'website',
        event_source_url: URL,
        custom_data: { value: 467.22, currency: 'EUR', order_id: '0rd3r1d' },
      },
      { external_id: ['us3r'], client_ip_address: IP, client_user_agent: UA },
    ],
  ])('the quick start sends %s as published', async (_, event, row, user) => {
    const sendServer = jest.fn(examples.env.push.sendServer);
    // As published: the minimal example's config is not typed for this package.
    const destinations: Destination.InitDestinations = {
      quickstart: {
        code: destinationGravity,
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
    expect(sent.user_data).toEqual(user);
  });
});
