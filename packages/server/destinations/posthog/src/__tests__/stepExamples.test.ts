// posthog-node is ESM-first and Jest can't parse it. Tests use env.PostHog
// mock, so stub the import to satisfy Jest's loader.
jest.mock('posthog-node', () => ({
  PostHog: class {},
}));

import type {
  Flow,
  WalkerOS,
  Mapping as WalkerOSMapping,
} from '@walkeros/core';
import { isObject } from '@walkeros/core';
import { applyExample } from '@walkeros/core/dev';
import { startFlow } from '@walkeros/collector';
import { examples } from '../dev';
import type { Env, Settings } from '../types';

type CallRecord = [string, ...unknown[]];

/**
 * PostHog destination is stateful — `env.PostHog` is a constructor, so the
 * `new PostHogClass(...)` call happens at init time. We record only the
 * method calls on the resulting client (capture / identify / groupIdentify /
 * enable / disable), which is what `out` describes. The constructor call
 * and `shutdown()` on destroy are intentionally filtered.
 */
function spyEnv(): { env: Env; collected: () => CallRecord[] } {
  const calls: CallRecord[] = [];

  const MockPostHog = class {
    apiKey: string;
    options: Record<string, unknown>;
    capture: jest.Mock;
    identify: jest.Mock;
    groupIdentify: jest.Mock;
    flush: jest.Mock;
    shutdown: jest.Mock;
    enable: jest.Mock;
    disable: jest.Mock;

    constructor(apiKey: string, options?: Record<string, unknown>) {
      this.apiKey = apiKey;
      this.options = options || {};
      this.capture = jest.fn((params: Record<string, unknown>) => {
        calls.push(['client.capture', params]);
      });
      this.identify = jest.fn((params: Record<string, unknown>) => {
        calls.push(['client.identify', params]);
      });
      this.groupIdentify = jest.fn((params: Record<string, unknown>) => {
        calls.push(['client.groupIdentify', params]);
      });
      // flush / shutdown are lifecycle — not captured (not in out)
      this.flush = jest.fn(() => Promise.resolve());
      this.shutdown = jest.fn(async () => {});
      this.enable = jest.fn(() => {
        calls.push(['client.enable']);
      });
      this.disable = jest.fn(() => {
        calls.push(['client.disable']);
      });
    }
  };

  return {
    env: { PostHog: MockPostHog },
    collected: () => calls,
  };
}

describe('posthog server destination — step examples', () => {
  it.each<[string, Flow.StepExample<Partial<Settings>>]>(
    Object.entries(examples.step),
  )('%s', async (name, example) => {
    const { env, collected } = spyEnv();

    const dest = jest.requireActual('../').default;
    const { elb } = await startFlow();

    // Effects before this index belong to a revoke's prior grant.
    let before = 0;
    const baseSettings: Partial<Settings> = { apiKey: 'phc_test' };

    if (example.command === 'consent') {
      const { settings, config } = applyExample(example, baseSettings);
      await elb('walker destination', {
        code: { ...dest, env },
        config: { ...config, settings },
      });
      // A revoke acts on a granted destination: its revoked keys are
      // granted first, and only the revoke's own calls are asserted.
      const input = isObject(example.in) ? example.in : {};
      const grant = Object.fromEntries(
        Object.entries(input)
          .filter(([, value]) => value === false)
          .map(([key]) => [key, true]),
      );
      if (Object.keys(grant).length) await elb('walker consent', grant);
      before = collected().length;
      await elb('walker consent', example.in as WalkerOS.Consent);
    } else {
      const event = example.in as WalkerOS.Event;
      const mapping = example.mapping as WalkerOSMapping.Rule | undefined;
      const mappingConfig = mapping
        ? { [event.entity]: { [event.action]: mapping } }
        : undefined;

      const { settings, config } = applyExample(example, baseSettings, {
        mapping: mappingConfig,
      });
      await elb('walker destination', {
        code: { ...dest, env },
        config: { ...config, settings },
      });
      await elb(event);
      // The destination batches by default: send what it holds.
      await elb('walker flush');
    }

    expect(collected().slice(before)).toEqual(example.out);
  });
});
