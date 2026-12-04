jest.mock('@rudderstack/rudder-sdk-node', () => {
  return class {
    constructor() {}
    track() {}
    identify() {}
    group() {}
    page() {}
    screen() {}
    alias() {}
    flush() {
      return Promise.resolve();
    }
  };
});

import type { WalkerOS, Mapping as WalkerOSMapping } from '@walkeros/core';
import { startFlow } from '@walkeros/collector';
import { examples } from '../dev';
import type { Env, RudderStackAnalyticsMock, Settings } from '../types';
import { applyExample, expectSimulationResolves } from '@walkeros/core/dev';

type Captured = [callable: string, ...args: unknown[]];

/**
 * Builds a recording Env where every SDK method appends to a shared
 * call log as ['analytics.method', params].
 */
function spyEnv(): { env: Env; collected: () => Captured[] } {
  const calls: Captured[] = [];

  const analytics: RudderStackAnalyticsMock = {
    track: (params, callback) => {
      calls.push(['analytics.track', params]);
      callback?.();
    },
    identify: (params, callback) => {
      calls.push(['analytics.identify', params]);
      callback?.();
    },
    group: (params, callback) => {
      calls.push(['analytics.group', params]);
      callback?.();
    },
    page: (params, callback) => {
      calls.push(['analytics.page', params]);
      callback?.();
    },
    screen: (params, callback) => {
      calls.push(['analytics.screen', params]);
      callback?.();
    },
    alias: (params, callback) => {
      calls.push(['analytics.alias', params]);
      callback?.();
    },
    flush: () => Promise.resolve(),
  };

  return { env: { analytics }, collected: () => calls };
}

describe('rudderstack server destination -- step examples', () => {
  it.each(Object.entries(examples.step))('%s', async (_name, rawExample) => {
    const example = rawExample as {
      in?: unknown;
      mapping?: unknown;
      out?: unknown;
      command?: string;
    };

    const { env, collected } = spyEnv();
    const dest = jest.requireActual('../').default;
    const { elb } = await startFlow();

    const baseSettings: Partial<Settings> & {
      writeKey: string;
      dataPlaneUrl: string;
    } = {
      writeKey: 'test-write-key',
      dataPlaneUrl: 'https://test.rudderstack.com',
      userId: 'user.id',
      anonymousId: 'user.session',
    };

    const event = example.in as WalkerOS.Event;
    const mapping = example.mapping as WalkerOSMapping.Rule | undefined;
    const mappingConfig = mapping
      ? { [event.entity]: { [event.action]: mapping } }
      : undefined;

    const { settings, config } = applyExample(rawExample, baseSettings, {
      mapping: mappingConfig,
    });

    await elb('walker destination', {
      code: { ...dest, env },
      config: { ...config, settings },
    });

    await elb(event);
    // The destination batches by default: send what it holds.
    await elb('walker flush');

    expect(collected()).toEqual(example.out);
  });
});

it('declares simulation paths that resolve', () =>
  expectSimulationResolves(examples.env));
