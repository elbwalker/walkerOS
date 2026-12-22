import { startFlow } from '@walkeros/collector';
import type { Destination, WalkerOS } from '@walkeros/core';
import { clone, createEvent, getEvent, Level } from '@walkeros/core';
import { mockScriptDocument } from '@walkeros/web-core/dev';
import { destinationPostHog } from '..';
import { examples } from '../dev';
import type { Rules, Settings } from '../types';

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

    await elb(
      getEvent('page view', {
        timestamp: 1700000104000,
        consent: { analytics: true },
      }),
    );

    expect(captures).toEqual([
      ['$pageview', {}, { timestamp: new Date(1700000104000) }],
    ]);
    const [[, , options]] = captures;
    expect(options).toEqual({ timestamp: expect.any(Date) });
  });
});

describe('posthog identity', () => {
  const granted = getEvent('page view', { consent: { marketing: true } });
  const withdrawn = getEvent('page view', { consent: {} });
  const login = getEvent('user login', { consent: { marketing: true } });
  const logout = createEvent({ name: 'user logout', user: {} });
  const identify = {
    map: { distinctId: { key: 'user.id', consent: { marketing: true } } },
  };

  it.each<
    [string, Partial<Settings>, Rules, WalkerOS.Event[], Array<string[]>]
  >([
    [
      'releases an id settings.identify set, once, when it stops resolving',
      { identify },
      {},
      [granted, withdrawn, withdrawn, granted],
      [
        ['identify', 'us3r'],
        ['capture', 'page view'],
        ['reset'],
        ['capture', 'page view'],
        ['capture', 'page view'],
        ['identify', 'us3r'],
        ['capture', 'page view'],
      ],
    ],
    [
      'assigns the group again after the release',
      {
        identify,
        group: { map: { type: { value: 'company' }, key: { value: 'c1' } } },
      },
      {},
      [granted, withdrawn, withdrawn],
      [
        ['identify', 'us3r'],
        ['group', 'company', 'c1'],
        ['capture', 'page view'],
        ['reset'],
        ['group', 'company', 'c1'],
        ['capture', 'page view'],
        ['capture', 'page view'],
      ],
    ],
    [
      'releases nothing when no id was set',
      { identify },
      {},
      [withdrawn],
      [['capture', 'page view']],
    ],
    [
      'keeps the id of a login rule on events without that rule',
      { identify: { map: { other: 'user.device' } } },
      { user: { login: { settings: { identify } } } },
      [login, withdrawn],
      [
        ['identify', 'us3r'],
        ['capture', 'user login'],
        ['capture', 'page view'],
      ],
    ],
    [
      'releases once on an event with a reset rule',
      { identify },
      { user: { logout: { silent: true, settings: { reset: true } } } },
      [granted, logout, withdrawn],
      [
        ['identify', 'us3r'],
        ['capture', 'page view'],
        ['reset'],
        ['capture', 'page view'],
      ],
    ],
    [
      'sends a number as text',
      { identify: { map: { distinctId: { value: 12345 } } } },
      {},
      [granted],
      [
        ['identify', '12345'],
        ['capture', 'page view'],
      ],
    ],
  ])('%s', async (_, settings, mapping, events, expected) => {
    const calls: unknown[][] = [];
    const { env, posthog } = sdkEnv();
    posthog.identify = (id) => calls.push(['identify', id]);
    posthog.group = (type, key) => calls.push(['group', type, key]);
    posthog.reset = () => calls.push(['reset']);
    posthog.capture = (name) => calls.push(['capture', name]);
    const { elb } = await startFlow({
      destinations: {
        posthog: {
          code: { ...destinationPostHog, env },
          config: { settings: { apiKey: 'phc_a', ...settings }, mapping },
        },
      },
    });

    for (const event of events) await elb(event);

    expect(calls).toEqual(expected);
  });

  it.each<['granted' | 'denied' | 'pending', unknown[][]]>([
    ['granted', [['opt_in', { captureEventName: false }]]],
    ['denied', [['opt_out']]],
    ['pending', []],
  ])('keeps a %s choice PostHog forgets on reset', async (choice, expected) => {
    const { env, posthog } = sdkEnv();
    const calls: unknown[][] = [];
    let status = choice;
    posthog.get_explicit_consent_status = () => status;
    posthog.reset = () => {
      status = 'pending';
    };
    posthog.opt_in_capturing = (options) => calls.push(['opt_in', options]);
    posthog.opt_out_capturing = () => calls.push(['opt_out']);
    const { elb } = await startFlow({
      destinations: {
        posthog: {
          code: { ...destinationPostHog, env },
          config: { settings: { apiKey: 'phc_a', identify } },
        },
      },
    });

    await elb(granted);
    await elb(withdrawn);

    expect(calls).toEqual(expected);
  });
});
