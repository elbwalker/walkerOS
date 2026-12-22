import type { Destination, StandardEventName } from '@walkeros/core';
import path from 'path';
import { startFlow } from '@walkeros/collector';
import { conformance, runExamples } from '@walkeros/collector/dev';
import { createIngest, getEvent } from '@walkeros/core';
import { expectSimulationResolves } from '@walkeros/core/dev';
import { destinationMeta } from '..';
import { examples, schemas } from '../dev';

const CLAIMS: StandardEventName[] = [
  'page view',
  'product view',
  'product add',
  'order complete',
];

const { settings } = examples.minimal;

const IP = '203.0.113.7';
const UA = 'Mozilla/5.0 (quickstart)';
const URL = 'https://www.example.com/';
const B = {
  source: { type: 'browser', platform: 'web', url: URL },
  consent: { marketing: true },
};
const CLIENT = { client_ip_address: IP, client_user_agent: UA };
const SHA_US3R =
  '273f9a3cb7d30a28b5e1a1040f4f0becae0bb574fab1f05e5653e78e93d2eb69';

describe('meta conformance', () => {
  beforeEach(() => {
    jest.useRealTimers();
  });

  it('conforms', async () => {
    await conformance('destination', destinationMeta, {
      profile: 'http',
      env: examples.env,
      examples: examples.step,
      schema: schemas.settings,
      settings,
      minimal: examples.minimal,
      root: path.join(__dirname, '..', '..'),
    });
  });

  it('maps the claimed standard events', async () => {
    await runExamples('destination', destinationMeta, examples.step, {
      settings,
      env: { push: examples.env.push, simulation: examples.env.simulation },
      claims: CLAIMS,
    });
  });

  it('declares simulation paths that resolve', () =>
    expectSimulationResolves(examples.env));

  it.each([
    [
      'a page view',
      getEvent('page view', {
        ...B,
        user: { device: 'c00k13', session: 's3ss10n' },
      }),
      {
        event_name: 'PageView',
        action_source: 'website',
        event_source_url: URL,
      },
      CLIENT,
    ],
    [
      'an order',
      getEvent('order complete', B),
      {
        event_name: 'Purchase',
        custom_data: { currency: 'EUR', value: 462, order_id: '0rd3r1d' },
      },
      { ...CLIENT, external_id: SHA_US3R },
    ],
  ])('the quick start sends %s as published', async (_, event, row, user) => {
    const sendServer = jest.fn(examples.env.push.sendServer);
    // As published: the minimal example's config is not typed for this package.
    const destinations: Destination.InitDestinations = {
      quickstart: {
        code: destinationMeta,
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
