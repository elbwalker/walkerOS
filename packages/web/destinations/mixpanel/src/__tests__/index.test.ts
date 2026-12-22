// mixpanel-browser is ESM-style and Jest's CJS transformer can't parse it at
// import time. The tests wire their own mock via env.mixpanel.
jest.mock('mixpanel-browser', () => ({
  __esModule: true,
  default: {},
}));

import { startFlow } from '@walkeros/collector';
import type { WalkerOS } from '@walkeros/core';
import { clone, createEvent, getEvent, Level } from '@walkeros/core';
import { mockScriptDocument } from '@walkeros/web-core/dev';
import { destinationMixpanel } from '..';
import { examples } from '../dev';
import type { Rules, Settings } from '../types';

describe('mixpanel destination', () => {
  it.each<[Partial<Settings>, string[], number]>([
    [{ batch_requests: false }, ['function', 'function'], 1],
    [{}, ['undefined', 'undefined'], 0],
  ])('reads the track answer with %j', async (extra, callbacks, count) => {
    const recorded: string[] = [];
    const lines: Array<[string, unknown]> = [];
    const env = clone(examples.env.push);
    env.document = mockScriptDocument();
    if (!env.mixpanel) throw new Error('env.mixpanel missing');
    env.mixpanel.track = (_event, _properties, callback) => {
      recorded.push(typeof callback);
      callback?.(0);
    };
    const { elb } = await startFlow({
      logger: {
        handler: (level, message, context) => {
          if (level === Level.ERROR) lines.push([message, context]);
        },
      },
      destinations: {
        mixpanel: {
          code: { ...destinationMixpanel, env },
          config: { settings: { apiKey: 'k', ...extra } },
        },
      },
    });

    expect((await elb(getEvent('product view'))).ok).toBe(true);
    expect((await elb(getEvent('product view'))).ok).toBe(true);

    expect(recorded).toEqual(callbacks);
    expect(lines).toEqual(
      Array.from({ length: count }, () => [
        expect.stringMatching(/^Mixpanel did not take the event/),
        expect.objectContaining({
          code: 'vendor-error',
          event: 'product view',
        }),
      ]),
    );
  });
});

describe('mixpanel identity', () => {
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
        ['track', 'page view'],
        ['reset'],
        ['track', 'page view'],
        ['track', 'page view'],
        ['identify', 'us3r'],
        ['track', 'page view'],
      ],
    ],
    [
      'releases nothing when no id was set',
      { identify },
      {},
      [withdrawn],
      [['track', 'page view']],
    ],
    [
      'keeps the id of a login rule on events without that rule',
      { identify: { map: { other: 'user.device' } } },
      { user: { login: { settings: { identify } } } },
      [login, withdrawn],
      [
        ['identify', 'us3r'],
        ['track', 'user login'],
        ['track', 'page view'],
      ],
    ],
    [
      'releases once on an event with a reset rule',
      { identify },
      { user: { logout: { silent: true, settings: { reset: true } } } },
      [granted, logout, withdrawn],
      [
        ['identify', 'us3r'],
        ['track', 'page view'],
        ['reset'],
        ['track', 'page view'],
      ],
    ],
    [
      'sends a number as text',
      { identify: { map: { distinctId: { value: 12345 } } } },
      {},
      [granted],
      [
        ['identify', '12345'],
        ['track', 'page view'],
      ],
    ],
  ])('%s', async (_, settings, mapping, events, expected) => {
    const calls: unknown[][] = [];
    const env = clone(examples.env.push);
    env.document = mockScriptDocument();
    if (!env.mixpanel) throw new Error('env.mixpanel missing');
    env.mixpanel.identify = (id) => calls.push(['identify', id]);
    env.mixpanel.reset = () => calls.push(['reset']);
    env.mixpanel.track = (name) => calls.push(['track', name]);
    const { elb } = await startFlow({
      destinations: {
        mixpanel: {
          code: { ...destinationMixpanel, env },
          config: { settings: { apiKey: 'k', ...settings }, mapping },
        },
      },
    });

    for (const event of events) await elb(event);

    expect(calls).toEqual(expected);
  });
});
