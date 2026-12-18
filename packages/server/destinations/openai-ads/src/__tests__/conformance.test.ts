import type { Destination, StandardEventName } from '@walkeros/core';
import path from 'path';
import { startFlow } from '@walkeros/collector';
import { conformance, runExamples } from '@walkeros/collector/dev';
import { createIngest, getEvent } from '@walkeros/core';
import { destinationOpenAIAds } from '..';
import { examples, schemas } from '../dev';

const CLAIMS: StandardEventName[] = [
  'page view',
  'product view',
  'product add',
  'order complete',
];

const { settings } = examples.minimal;
const env = { push: examples.env.push, simulation: examples.env.simulation };
const { pageView, productViewed, productAdded, purchase, ...others } =
  examples.step;
const claimed = { pageView, productViewed, productAdded, purchase };

const IP = '203.0.113.7';
const UA = 'Mozilla/5.0 (quickstart)';
const URL = 'https://www.example.com/';
const B = {
  source: { type: 'browser', platform: 'web', url: URL },
  consent: { marketing: true },
};
const CLIENT = { ip_address: IP, user_agent: UA };
// sha256('us3r'), the walkerOS user id the own rules send as external id.
const US3R_SHA256 =
  '273f9a3cb7d30a28b5e1a1040f4f0becae0bb574fab1f05e5653e78e93d2eb69';

describe('openai-ads conformance', () => {
  beforeEach(() => {
    jest.useRealTimers();
  });

  it('conforms', async () => {
    await conformance('destination', destinationOpenAIAds, {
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
    await runExamples('destination', destinationOpenAIAds, claimed, {
      settings,
      env,
      claims: CLAIMS,
    });
  });

  it('sends the claimed standard events with its own rules', async () => {
    const withoutRules = Object.fromEntries(
      Object.entries(claimed).map(([name, { mapping, ...example }]) => [
        name,
        example,
      ]),
    );
    await runExamples('destination', destinationOpenAIAds, withoutRules, {
      settings,
      env,
    });
  });

  it('runs the other examples, failures included', async () => {
    await runExamples('destination', destinationOpenAIAds, others, {
      settings,
      env,
    });
  });

  it.each([
    [
      'a page view',
      getEvent('page view', {
        ...B,
        user: { device: 'c00k13', session: 's3ss10n' },
      }),
      {
        type: 'page_viewed',
        action_source: 'web',
        source_url: URL,
        user: CLIENT,
      },
    ],
    [
      'an order',
      getEvent('order complete', B),
      {
        type: 'order_created',
        user: { external_ids_sha256: [US3R_SHA256], ...CLIENT },
      },
    ],
  ])('the quick start sends %s as published', async (_, event, row) => {
    const sendServer = jest.fn(examples.env.push.sendServer);
    // As published: the minimal example's config is not typed for this package.
    const destinations: Destination.InitDestinations = {
      quickstart: {
        code: destinationOpenAIAds,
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
  });
});
