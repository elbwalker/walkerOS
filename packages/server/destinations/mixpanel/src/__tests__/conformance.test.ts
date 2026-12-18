import path from 'path';
import { startFlow } from '@walkeros/collector';
import { conformance } from '@walkeros/collector/dev';
import type { Destination, Logger } from '@walkeros/core';
import {
  clone,
  createEvent,
  createIngest,
  getEvent,
  Level,
} from '@walkeros/core';
import { destinationMixpanel } from '..';
import { examples, schemas } from '../dev';
import type { MixpanelCallback, MixpanelClient } from '../types';

const IP = '203.0.113.7';
const UA = 'Mozilla/5.0 (quickstart)';
const URL = 'https://www.example.com/';
const B = {
  source: { type: 'browser', platform: 'web', url: URL },
  consent: { marketing: true },
};

describe('mixpanel conformance', () => {
  beforeEach(() => {
    jest.useRealTimers();
  });

  it('conforms', async () => {
    await conformance('destination', destinationMixpanel, {
      profile: 'sdk-env',
      examples: examples.step,
      schema: schemas.settings,
      settings: examples.minimal.settings,
      env: { push: examples.env.push, simulation: examples.env.simulation },
      minimal: examples.minimal,
      root: path.join(__dirname, '..', '..'),
      pending: [
        { item: 1, example: 'aliasBeforeTrack' },
        { item: 1, example: 'allPeopleOperations' },
        { item: 1, example: 'companyGroupProfile' },
        { item: 1, example: 'defaultEventForwarding' },
        { item: 1, example: 'historicalImport' },
        { item: 1, example: 'perEventIdentify' },
        { item: 1, example: 'trackWithGroup' },
        { item: 1, example: 'trackWithInclude' },
        { item: 1, example: 'userLoginPeopleSet' },
      ],
    });
  });
});

describe('mixpanel quick start', () => {
  it.each([
    [
      'a page view',
      getEvent('page view', {
        ...B,
        user: { device: 'c00k13', session: 's3ss10n' },
      }),
      { $device_id: 'c00k13' },
    ],
    [
      'an order',
      getEvent('order complete', B),
      { $device_id: 'c00k13', $user_id: 'us3r' },
    ],
  ])('the quick start sends %s as published', async (_, event, properties) => {
    const { Mixpanel } = examples.env.push;
    if (!Mixpanel) throw new Error('examples.env.push has no Mixpanel');
    const track = jest.fn(
      (
        _name: string,
        _properties: Record<string, unknown>,
        callback?: MixpanelCallback,
      ) => callback?.(undefined),
    );
    const client: MixpanelClient = { ...Mixpanel.init(), track };
    // As published: the minimal example's config is not typed for this package.
    const destinations: Destination.InitDestinations = {
      quickstart: {
        code: destinationMixpanel,
        config: {
          ...examples.minimal.config,
          settings: examples.minimal.settings,
        },
        env: { Mixpanel: { init: () => client } },
      },
    };
    const { collector } = await startFlow({ destinations });

    const result = await collector.push(event, {
      ingest: { ...createIngest('express'), ip: IP, userAgent: UA },
    });

    expect(result.ok).toBe(true);
    expect(track).toHaveBeenCalledTimes(1);
    expect(track).toHaveBeenCalledWith(
      event.name,
      properties,
      expect.any(Function),
    );
  });
});

describe('mixpanel declared skips', () => {
  it('write one DEBUG line naming the event and the mapping key', async () => {
    const lines: Array<[Level, string, unknown]> = [];
    const handler: Logger.Handler = (level, message, context) => {
      lines.push([level, message, context]);
    };
    const event = createEvent({ name: 'company update' });
    const { collector } = await startFlow({
      logger: { level: 'DEBUG', handler },
      destinations: {
        mixpanel: {
          code: { ...destinationMixpanel, env: clone(examples.env.push) },
          config: {
            settings: { apiKey: 'token' },
            mapping: {
              company: {
                update: {
                  silent: true,
                  settings: {
                    groupProfile: {
                      map: { key: 'data.none', id: 'data.none' },
                    },
                  },
                },
              },
            },
          },
        },
      },
    });
    await collector.push(event);

    const skipped = lines.filter(([, message]) => message.includes('skipped'));
    expect(skipped).toHaveLength(1);
    expect(skipped[0][0]).toBe(Level.DEBUG);
    expect(skipped[0][1]).toBe(
      'Mixpanel skipped groupProfile: groupProfile resolved to nothing',
    );
    expect(skipped[0][2]).toMatchObject({ mappingKey: 'groupProfile' });
  });
});
