import { startFlow } from '@walkeros/collector';
import { getEvent } from '@walkeros/core';
import { mockScriptDocument } from '@walkeros/web-core/dev';
import { destinationSnowplow } from '..';
import { examples } from '../dev';
import type { Config, Env, SnowplowFunction } from '../types';

describe('snowplow quick start', () => {
  it('the quick start sends the page view to the collector', async () => {
    // sp.js commands as sent, without the tracker suffix (`trackPageView:sp`)
    const calls: unknown[][] = [];
    const snowplow: SnowplowFunction = (method, ...args) => {
      calls.push([String(method).split(':')[0], ...args]);
    };
    const env: Env = { window: { snowplow }, document: mockScriptDocument() };
    const { elb } = await startFlow({
      destinations: {
        snowplow: {
          code: { ...destinationSnowplow, env },
          // The published config, typed for this destination's rules
          config: {
            ...(examples.minimal.config as Config),
            settings: examples.minimal.settings,
          },
        },
      },
    });

    const result = await elb(
      getEvent('page view', { consent: { analytics: true } }),
    );

    expect(result.failed).toBeUndefined();
    expect(calls.filter(([method]) => method === 'trackPageView')).toEqual([
      ['trackPageView', { timestamp: { type: 'dtm', value: 1700000000000 } }],
    ]);
  });
});
