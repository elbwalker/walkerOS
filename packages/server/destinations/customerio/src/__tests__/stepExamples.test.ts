import type { WalkerOS, Mapping as WalkerOSMapping } from '@walkeros/core';
import { startFlow } from '@walkeros/collector';
import { examples } from '../dev';
import type {
  Env,
  CustomerIoTrackClientMock,
  CustomerIoApiClientMock,
  Settings,
} from '../types';
import { applyExample, expectSimulationResolves } from '@walkeros/core/dev';

type CallRecord = [string, ...unknown[]];

/**
 * Builds a recording Env where every SDK method appends to a shared
 * call log as ['trackClient.method', ...args] or ['apiClient.method', ...args].
 */
function spyEnv(): { env: Env; collected: () => CallRecord[] } {
  const calls: CallRecord[] = [];

  const trackClient: CustomerIoTrackClientMock = {
    identify: async (...args) => {
      calls.push(['trackClient.identify', ...args]);
    },
    track: async (...args) => {
      calls.push(['trackClient.track', ...args]);
    },
    trackAnonymous: async (...args) => {
      calls.push(['trackClient.trackAnonymous', ...args]);
    },
    destroy: async (...args) => {
      calls.push(['trackClient.destroy', ...args]);
    },
    suppress: async (...args) => {
      calls.push(['trackClient.suppress', ...args]);
    },
    unsuppress: async (...args) => {
      calls.push(['trackClient.unsuppress', ...args]);
    },
    addDevice: async (...args) => {
      calls.push(['trackClient.addDevice', ...args]);
    },
    deleteDevice: async (...args) => {
      calls.push(['trackClient.deleteDevice', ...args]);
    },
    mergeCustomers: async (...args) => {
      calls.push(['trackClient.mergeCustomers', ...args]);
    },
  };

  const apiClient: CustomerIoApiClientMock = {
    sendEmail: async (request) => {
      calls.push(['apiClient.sendEmail', request]);
    },
    sendPush: async (request) => {
      calls.push(['apiClient.sendPush', request]);
    },
  };

  return {
    env: { trackClient, apiClient },
    collected: () => calls,
  };
}

describe('customerio server destination -- step examples', () => {
  // Non-public examples (silent, failures) run in the conformance test.
  const published = Object.entries(examples.step).filter(
    ([, example]) => example.public !== false,
  );

  it.each(published)('%s', async (_name, rawExample) => {
    const example = rawExample as {
      in?: unknown;
      mapping?: unknown;
      out?: unknown;
      command?: string;
    };

    const { env, collected } = spyEnv();
    const dest = jest.requireActual('../').default;
    const { elb } = await startFlow();

    const event = example.in as WalkerOS.Event;
    const mapping = example.mapping as WalkerOSMapping.Rule | undefined;
    const mappingConfig = mapping
      ? { [event.entity]: { [event.action]: mapping } }
      : undefined;

    const baseSettings: Partial<Settings> = {
      siteId: 'test-site-id',
      apiKey: 'test-api-key',
    };
    const { settings, config } = applyExample(rawExample, baseSettings, {
      mapping: mappingConfig,
    });

    elb('walker destination', {
      code: { ...dest, env },
      config: { ...config, settings },
    });

    await elb(event);

    expect(collected()).toEqual(example.out);
  });
});

it('declares simulation paths that resolve', () =>
  expectSimulationResolves(examples.env));
