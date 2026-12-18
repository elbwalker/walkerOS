import { startFlow } from '@walkeros/collector';
import type { Destination } from '@walkeros/core';
import { clone, getEvent, Level } from '@walkeros/core';
import { mockScriptDocument } from '@walkeros/web-core/dev';
import { destinationPostHog } from '..';
import { examples } from '../dev';

function sdkEnv() {
  const env = clone(examples.env.push);
  env.document = mockScriptDocument();
  const posthog = env.posthog;
  if (!posthog) throw new Error('env.posthog missing');
  return { env, posthog };
}

describe('posthog destination', () => {
  it("calls the operator's loaded", async () => {
    const { env, posthog } = sdkEnv();
    posthog.init = (_token, config) => {
      config?.loaded?.(posthog);
      return posthog;
    };
    const loaded = jest.fn();
    const { elb } = await startFlow({
      destinations: {
        posthog: {
          code: { ...destinationPostHog, env },
          config: { settings: { apiKey: 'phc_a', loaded } },
        },
      },
    });

    await elb(getEvent('product view'));

    expect(loaded.mock.calls).toEqual([[posthog]]);
  });

  it('dropped capture: one ERROR line', async () => {
    const { env, posthog } = sdkEnv();
    posthog.capture = () => undefined;
    const lines: Array<[string, unknown]> = [];
    const { elb } = await startFlow({
      logger: {
        handler: (level, message, context) => {
          if (level === Level.ERROR) lines.push([message, context]);
        },
      },
      destinations: {
        posthog: {
          code: { ...destinationPostHog, env },
          config: { settings: { apiKey: 'phc_a' } },
        },
      },
    });

    expect((await elb(getEvent('product view'))).ok).toBe(true);
    expect((await elb(getEvent('product view'))).ok).toBe(true);

    expect(lines).toEqual([
      [
        expect.stringMatching(/^PostHog did not capture the event/),
        expect.objectContaining({
          code: 'vendor-error',
          event: 'product view',
        }),
      ],
    ]);
  });

  it('quick start captures $pageview', async () => {
    const { env, posthog } = sdkEnv();
    const captures: unknown[][] = [];
    posthog.capture = (...args) => {
      captures.push(args);
      return { event: args[0] };
    };
    // As published: the minimal example's config is not typed for this package.
    const destinations: Destination.InitDestinations = {
      quickstart: {
        code: { ...destinationPostHog, env },
        config: {
          ...examples.minimal.config,
          settings: examples.minimal.settings,
        },
      },
    };
    const { elb } = await startFlow({ destinations });

    await elb(getEvent('page view', { timestamp: 1700000104000 }));

    expect(captures).toEqual([
      ['$pageview', {}, { timestamp: new Date(1700000104000) }],
    ]);
    const [[, , options]] = captures;
    expect(options).toEqual({ timestamp: expect.any(Date) });
  });
});
