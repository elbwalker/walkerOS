import type { Mapping, WalkerOS } from '@walkeros/core';
import { startFlow } from '@walkeros/collector';
import { createEvent, getEvent, Logger } from '@walkeros/core';
import { destinationTwitter } from '..';
import type { HashKey } from '../hash';
import type { Config, Env, Settings } from '../types';

/**
 * Pushes an event of the given user to X, with each key of data mapped to
 * the user_data key of the same name, and returns what was sent and the
 * ERROR lines written.
 */
async function send(
  user: WalkerOS.User,
  doNotHash?: HashKey[],
  data: WalkerOS.Properties = {},
) {
  const bodies: string[] = [];
  const errors: unknown[] = [];
  const env: Env = {
    sendServer: async (_url, body) => {
      bodies.push(String(body));
      return { data: {} };
    },
  };
  const settings: Settings = {
    pixelId: 'o8z6j',
    eventId: 'tw-o8z6j-o8z21',
    consumerKey: 'consumer-key',
    consumerSecret: 'consumer-secret',
    accessToken: 'access-token',
    accessTokenSecret: 'access-token-secret',
    ip: false,
    userAgent: false,
    doNotHash,
    user_data: Object.fromEntries(
      Object.keys(data).map((key) => [key, `data.${key}`]),
    ),
  };
  const { collector } = await startFlow({
    logger: {
      handler: (level, message, context) => {
        if (level === Logger.Level.ERROR) errors.push([message, context]);
      },
    },
    destinations: {
      twitter: {
        code: destinationTwitter,
        config: { settings, mapping: { page: { view: {} } } },
        env,
      },
    },
  });

  const result = await collector.push(
    createEvent({ name: 'page view', user, data }),
  );
  await collector.command('shutdown');

  return { result, bodies, errors };
}

describe('X identifier hashing', () => {
  it.each<[string, WalkerOS.User, HashKey[], unknown[]]>([
    [
      'email is trimmed and lowercased',
      { email: ' User@Example.com ' },
      [],
      [
        {
          hashed_email:
            'b4c9a289323b21a01c3e940f150eb9b8c542587f1abfd8f0e1cc1ffc5e475514',
        },
      ],
    ],
    // normalization-ph: E.164, sha256('+491701234567')
    [
      'phone is brought to E.164',
      { phone: ' +49 170 123-4567 ' },
      [],
      [
        {
          hashed_phone_number:
            'b4267a2234e2072fa4d2e8d89fbe727c50fc414731d6ecacc2ed3d00f05038d1',
        },
      ],
    ],
    // normalization-ph: the (0) trunk is no part of E.164, sha256('+4915123456789')
    [
      'phone drops a (0) trunk',
      { phone: '+49 (0)151 23456789' },
      [],
      [
        {
          hashed_phone_number:
            '663a4322addcdcc2be9435bfd2505066dc1048b89d33e48f363119f18bdd71e8',
        },
      ],
    ],
    [
      'doNotHash values are sent as mapped',
      {
        email:
          'B4C9A289323B21A01C3E940F150EB9B8C542587F1ABFD8F0E1CC1FFC5E475514',
      },
      ['email'],
      [
        {
          hashed_email:
            'B4C9A289323B21A01C3E940F150EB9B8C542587F1ABFD8F0E1CC1FFC5E475514',
        },
      ],
    ],
  ])('%s', async (_, user, doNotHash, expected) => {
    const { result, bodies } = await send(user, doNotHash);

    expect(result.ok).toBe(true);
    expect(JSON.parse(bodies[0]).conversions[0].identifiers).toEqual(expected);
  });

  it('leaves out a list under email and a phone without its country code, reported in one ERROR line', async () => {
    const { result, bodies, errors } = await send(
      { email: 'user@example.com' },
      [],
      {
        email: ['user@example.com', 'jane@example.com'],
        phone: '0151 23456789',
        twclid: 'click-1',
      },
    );

    expect(result.ok).toBe(true);
    expect(JSON.parse(bodies[0]).conversions[0].identifiers).toEqual([
      { twclid: 'click-1' },
    ]);
    expect(errors).toEqual([
      [
        expect.stringContaining(
          'X user data values left out: email (a list under a key that takes one value), phone (a national number without country code, or not E.164)',
        ),
        { step: 'destination.twitter', code: 'not-sent', event: 'page view' },
      ],
    ]);
  });

  it('sends no empty email or phone, so an event with nothing else fails', async () => {
    const { result, bodies } = await send({ email: '  ', phone: '' });

    expect(bodies).toEqual([]);
    expect(result.ok).toBe(false);
    expect(result.failed?.twitter?.reason).toMatchObject({
      code: 'missing-input',
    });
  });
});

describe('X email and phone behind a consent gate', () => {
  // sha256('person@example.com') and sha256('+491701234567')
  const person = [
    {
      hashed_email:
        '542d240129883c019e106e3b1b2d3f3cb3537c43c425364de8e951d5a3083345',
    },
    {
      hashed_phone_number:
        'b4267a2234e2072fa4d2e8d89fbe727c50fc414731d6ecacc2ed3d00f05038d1',
    },
  ];
  const gate = (key: string): Mapping.Value => ({
    key,
    consent: { marketing: true },
  });
  const settings: Settings = {
    pixelId: 'o8z6j',
    eventId: 'tw-o8z6j-o8z21',
    consumerKey: 'consumer-key',
    consumerSecret: 'consumer-secret',
    accessToken: 'access-token',
    accessTokenSecret: 'access-token-secret',
  };
  const gated: Settings = {
    ...settings,
    user_data: { email: gate('user.email'), phone: gate('user.phone') },
  };

  const rule = { order: { complete: {} } };
  // sha256('jane@example.com') and sha256('+14255551234'), other than
  // event.user's
  const jane = [
    {
      hashed_email:
        '8c87b489ce35cf2e2f39f80e282cb2e804932a56a213983eeeb428407d43b52d',
    },
    {
      hashed_phone_number:
        'c59475d96e9f01d7d18d06cfad84dd02333207f02c0c2c5663ef2782cda0390e',
    },
  ];
  const both = { email: gate('user.email'), phone: gate('user.phone') };
  const others = { email: gate('data.email'), phone: gate('data.phone') };
  const userData = (map: Mapping.Map): Mapping.Value => ({
    map: { user_data: { map } },
  });
  const inRule = (map: Mapping.Map): Config => ({
    settings,
    mapping: { order: { complete: { data: userData(map) } } },
  });
  const inData = (map: Mapping.Map): Config => ({
    settings,
    data: userData(map),
    mapping: rule,
  });
  const inSettings = (settings: Settings): Config => ({
    settings,
    mapping: rule,
  });

  it.each<[string, boolean, Config, unknown[]]>([
    ['granted', true, inSettings(gated), [person]],
    ['denied', false, inSettings(gated), []],
    [
      'denied, doNotHash',
      false,
      inSettings({ ...gated, doNotHash: ['email', 'phone'] }),
      [],
    ],
    [
      'denied for the email only',
      false,
      inSettings({ ...settings, user_data: { email: gate('user.email') } }),
      [[person[1]]],
    ],
    ['no user_data', false, inSettings(settings), [person]],
    ['denied in the rule data', false, inRule(both), []],
    ['denied in config.data', false, inData(both), []],
    ['granted in the rule data', true, inRule(others), [jane]],
    ['granted in config.data', true, inData(others), [jane]],
    [
      'denied in the rule data for the email only',
      false,
      inRule({ email: both.email }),
      [[person[1]]],
    ],
    [
      'denied in the rule data, named without a gate in the settings',
      false,
      {
        ...inRule(both),
        settings: { ...settings, user_data: { email: 'user.email' } },
      },
      [[person[0]]],
    ],
    [
      'a function as user_data, which names no key',
      false,
      {
        settings,
        data: { map: { user_data: { fn: () => ({}) } } },
        mapping: rule,
      },
      [person],
    ],
  ])(
    'sends a consent-gated identity as the gate decides (%s)',
    async (_, marketing, config, sent) => {
      const bodies: string[] = [];
      const { collector } = await startFlow({
        destinations: {
          twitter: {
            code: destinationTwitter,
            config,
            env: {
              sendServer: async (_url: string, body: string) => {
                bodies.push(body);
                return { data: {} };
              },
            },
          },
        },
      });

      const result = await collector.push(
        getEvent('order complete', {
          data: { email: 'jane@example.com', phone: '+14255551234' },
          user: { email: 'person@example.com', phone: '+491701234567' },
          consent: { marketing },
        }),
      );

      expect(
        bodies.map((body) => JSON.parse(body).conversions[0].identifiers),
      ).toEqual(sent);
      expect(result.failed?.twitter?.reason?.code).toBe(
        sent.length ? undefined : 'missing-input',
      );
    },
  );
});
