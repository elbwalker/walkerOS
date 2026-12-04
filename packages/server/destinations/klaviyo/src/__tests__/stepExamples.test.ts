jest.mock('klaviyo-api', () => ({
  __esModule: true,
  ApiKeySession: class {
    constructor() {}
  },
  EventsApi: class {
    constructor() {}
    createEvent() {
      return Promise.resolve({});
    }
  },
  ProfilesApi: class {
    constructor() {}
    createOrUpdateProfile() {
      return Promise.resolve({});
    }
  },
}));

import type { WalkerOS, Mapping as WalkerOSMapping } from '@walkeros/core';
import { startFlow } from '@walkeros/collector';
import { examples } from '../dev';
import type {
  Env,
  KlaviyoEventsApiMock,
  KlaviyoProfilesApiMock,
  Settings,
} from '../types';
import { applyExample, expectSimulationResolves } from '@walkeros/core/dev';

type CallRecord = [callable: string, ...args: unknown[]];

/**
 * Klaviyo wraps the `klaviyo-api` SDK. We build fake api instances whose
 * methods push `[method.path, ...args]` onto a shared call log, then compare
 * against `example.out` which is always `[[callable, ...args], ...]`.
 *
 * No init-time calls to filter — the destination only touches the SDK when
 * an event is pushed and identity resolves.
 */
function spyEnv(): { env: Env; collected: () => CallRecord[] } {
  const calls: CallRecord[] = [];

  const eventsApi: KlaviyoEventsApiMock = {
    createEvent: async (params) => {
      calls.push(['eventsApi.createEvent', params]);
      return {};
    },
  };

  const profilesApi: KlaviyoProfilesApiMock = {
    createOrUpdateProfile: async (params) => {
      calls.push(['profilesApi.createOrUpdateProfile', params]);
      return {};
    },
  };

  return { env: { eventsApi, profilesApi }, collected: () => calls };
}

describe('klaviyo server destination -- step examples', () => {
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

    const baseSettings: Partial<Settings> & { apiKey: string } = {
      apiKey: 'pk_test_key',
      email: 'user.email',
      externalId: 'user.id',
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

    expect(collected()).toEqual(example.out);
  });
});

it('declares simulation paths that resolve', () =>
  expectSimulationResolves(examples.env));
