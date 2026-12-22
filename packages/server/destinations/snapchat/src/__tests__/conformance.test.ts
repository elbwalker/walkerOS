import type { Destination } from '@walkeros/core';
import path from 'path';
import { startFlow } from '@walkeros/collector';
import { conformance, runExamples } from '@walkeros/collector/dev';
import { createIngest, getEvent } from '@walkeros/core';
import { destinationSnapchat } from '..';
import { examples, schemas } from '../dev';

const IP = '203.0.113.7';
const UA = 'Mozilla/5.0 (quickstart)';
const URL = 'https://www.example.com/';
const B = {
  source: { type: 'browser', platform: 'web', url: URL },
  consent: { marketing: true },
};
const CLIENT = { client_ip_address: IP, client_user_agent: UA };
// The fixture the examples' endpoint pins, not the minimal placeholders.
const SETTINGS = { accessToken: 's3cr3t', pixelId: 'p1x3l1d' };
const SHA_US3R =
  '273f9a3cb7d30a28b5e1a1040f4f0becae0bb574fab1f05e5653e78e93d2eb69';

describe('snapchat conformance', () => {
  beforeEach(() => {
    jest.useRealTimers();
  });

  it('conforms', async () => {
    await conformance('destination', destinationSnapchat, {
      profile: 'http',
      env: examples.env,
      examples: examples.step,
      schema: schemas.settings,
      settings: SETTINGS,
      minimal: examples.minimal,
      root: path.join(__dirname, '..', '..'),
    });
  });

  it('fails an event Snapchat answers INVALID inside a 2xx', async () => {
    const { rejectedEvent } = examples.step;
    await runExamples(
      'destination',
      destinationSnapchat,
      { rejectedEvent },
      { settings: SETTINGS, env: examples.env },
    );
  });

  it('counts the quantity in the add to cart value', async () => {
    const { addToCartQuantity } = examples.step;
    await runExamples(
      'destination',
      destinationSnapchat,
      { addToCartQuantity },
      { settings: SETTINGS, env: examples.env },
    );
  });

  it.each([
    [
      'a page view',
      getEvent('page view', {
        ...B,
        user: { device: 'c00k13', session: 's3ss10n' },
      }),
      { event_name: 'PAGE_VIEW', action_source: 'WEB', event_source_url: URL },
      CLIENT,
    ],
    [
      'an order',
      getEvent('order complete', B),
      {
        event_name: 'PURCHASE',
        custom_data: { value: 462, currency: 'EUR', order_id: '0rd3r1d' },
      },
      { ...CLIENT, external_id: SHA_US3R },
    ],
  ])('the quick start sends %s as published', async (_, event, row, user) => {
    const sendServer = jest.fn(examples.env.push.sendServer);
    // As published: the minimal example's config is not typed for this package.
    const destinations: Destination.InitDestinations = {
      quickstart: {
        code: destinationSnapchat,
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
    const [sent] = JSON.parse(String(sendServer.mock.calls[0][1])).data;
    expect(sent).toMatchObject(row);
    expect(sent.user_data).toEqual(user);
  });
});
