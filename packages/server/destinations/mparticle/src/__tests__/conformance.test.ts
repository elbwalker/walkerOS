import type { Destination } from '@walkeros/core';
import path from 'path';
import { startFlow } from '@walkeros/collector';
import { conformance } from '@walkeros/collector/dev';
import { createIngest, getEvent } from '@walkeros/core';
import { destinationMParticle } from '..';
import { examples, schemas } from '../dev';

const IP = '203.0.113.7';
const UA = 'Mozilla/5.0 (quickstart)';
const URL = 'https://www.example.com/';
const B = {
  source: { type: 'browser', platform: 'web', url: URL },
  consent: { marketing: true },
};

describe('mparticle conformance', () => {
  beforeEach(() => {
    jest.useRealTimers();
  });

  it('conforms', async () => {
    await conformance('destination', destinationMParticle, {
      profile: 'http',
      env: examples.env,
      examples: examples.step,
      schema: schemas.settings,
      settings: examples.minimal.settings,
      minimal: examples.minimal,
      root: path.join(__dirname, '..', '..'),
      pending: [{ item: 1, example: 'identityAndAttributes' }],
    });
  });

  it.each([
    [
      'a page view',
      getEvent('page view', {
        ...B,
        user: { device: 'c00k13', session: 's3ss10n' },
      }),
      { event_type: 'custom_event', data: { event_name: 'page view' } },
      undefined,
    ],
    [
      'an order',
      getEvent('order complete', B),
      { event_type: 'custom_event', data: { event_name: 'order complete' } },
      { customer_id: 'us3r' },
    ],
  ])(
    'the quick start sends %s as published',
    async (_, event, row, identities) => {
      const sendServer = jest.fn(examples.env.push.sendServer);
      // As published: the minimal example's config is not typed for this package.
      const destinations: Destination.InitDestinations = {
        quickstart: {
          code: destinationMParticle,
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
      const batch = JSON.parse(String(sendServer.mock.calls[0][1]));
      expect(batch.events[0]).toMatchObject(row);
      expect(batch.user_identities).toEqual(identities);
    },
  );

  it.each([
    ['an empty map', {}],
    ['a map of its own', { email: 'user.email' }],
  ])(
    'sends no default customer_id with userIdentities set to %s',
    async (_, userIdentities) => {
      const sendServer = jest.fn(examples.env.push.sendServer);
      const { collector } = await startFlow({
        destinations: {
          mparticle: {
            code: destinationMParticle,
            config: {
              settings: { ...examples.minimal.settings, userIdentities },
            },
            env: { ...examples.env.push, sendServer },
          },
        },
      });

      await collector.push(getEvent('order complete', B));

      expect(sendServer).toHaveBeenCalledTimes(1);
      const batch = JSON.parse(String(sendServer.mock.calls[0][1]));
      expect(batch.user_identities).toBeUndefined();
    },
  );
});
