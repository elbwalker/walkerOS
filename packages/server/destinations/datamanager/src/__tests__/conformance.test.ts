import type { Destination } from '@walkeros/core';
import path from 'path';
import { startFlow } from '@walkeros/collector';
import { conformance, runExamples } from '@walkeros/collector/dev';
import { createIngest, getEvent } from '@walkeros/core';
import { destinationDataManager } from '..';
import { examples, schemas } from '../dev';

// The runs without an injected auth client build their own: a stand-in that
// answers with request headers, so no Google OAuth is attempted.
jest.mock('google-auth-library', () => ({
  __esModule: true,
  GoogleAuth: class {
    getClient() {
      return Promise.resolve({
        getRequestHeaders: () =>
          Promise.resolve(
            new Headers({ authorization: 'Bearer ya29.c.test_token' }),
          ),
      });
    }
  },
}));

const IP = '203.0.113.7';
const UA = 'Mozilla/5.0 (quickstart)';
const B = {
  source: { type: 'browser', platform: 'web', url: 'https://www.example.com/' },
  consent: { marketing: true },
};

describe('datamanager conformance', () => {
  beforeEach(() => {
    jest.useRealTimers();
  });

  it('conforms', async () => {
    await conformance('destination', destinationDataManager, {
      profile: 'sdk-env',
      examples: examples.step,
      schema: schemas.settings,
      settings: examples.minimal.settings,
      env: { push: examples.env.push, simulation: examples.env.simulation },
      minimal: examples.minimal,
      root: path.join(__dirname, '..', '..'),
    });
  });

  it('runs every example to its declared out and outcome', () =>
    runExamples('destination', destinationDataManager, examples.step, {
      settings: examples.minimal.settings,
      env: { push: examples.env.push, simulation: examples.env.simulation },
    }));

  it.each([['an order', getEvent('order complete', B)]])(
    'the quick start sends %s as published',
    async (_, event) => {
      const sendServer = jest.fn(examples.env.push.sendServer);
      // As published: the minimal example's config is not typed for this package.
      const destinations: Destination.InitDestinations = {
        quickstart: {
          code: destinationDataManager,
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
      const body = JSON.parse(String(sendServer.mock.calls[0][1]));
      expect(body.events[0]).toMatchObject({
        transactionId: '0rd3r1d',
        eventDeviceInfo: { ipAddress: IP, userAgent: UA },
      });
      expect(body.destinations).toEqual(examples.minimal.settings.destinations);
    },
  );
});
