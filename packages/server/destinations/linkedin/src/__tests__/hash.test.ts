import type { Mapping, WalkerOS } from '@walkeros/core';
import { startFlow } from '@walkeros/collector';
import { createEvent, getEvent, Logger } from '@walkeros/core';
import { destinationLinkedIn } from '..';
import type { HashKey } from '../hash';
import type { Config, Env, Settings } from '../types';

/**
 * Pushes an event of the given user to LinkedIn, with each key of data mapped
 * to the user_data key of the same name, and returns what was sent and the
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
    accessToken: 's3cr3t',
    conversionRuleId: '12345678',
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
      linkedin: {
        code: destinationLinkedIn,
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

describe('LinkedIn email hashing', () => {
  // normalization-em: lowercase, without any whitespace
  it.each<[string, string, HashKey[], string]>([
    [
      'the email is trimmed and lowercased',
      ' User@Example.com ',
      [],
      'b4c9a289323b21a01c3e940f150eb9b8c542587f1abfd8f0e1cc1ffc5e475514',
    ],
    [
      'the email loses every whitespace',
      ' Jane .Doe@Example.com',
      [],
      '86e0b9e56c17cc4d12387e1949b85053fbe73bc3ce5a1188713a9d300cc6133d',
    ],
    [
      'a doNotHash email is sent as mapped',
      'B4C9A289323B21A01C3E940F150EB9B8C542587F1ABFD8F0E1CC1FFC5E475514',
      ['email'],
      'B4C9A289323B21A01C3E940F150EB9B8C542587F1ABFD8F0E1CC1FFC5E475514',
    ],
  ])('%s', async (_, email, doNotHash, idValue) => {
    const { result, bodies } = await send({ email }, doNotHash);

    expect(result.ok).toBe(true);
    expect(JSON.parse(bodies[0]).elements[0].user.userIds).toEqual([
      { idType: 'SHA256_EMAIL', idValue },
    ]);
  });

  it('leaves out a list under email and reports it in one ERROR line', async () => {
    const { result, bodies, errors } = await send(
      { email: 'user@example.com' },
      [],
      { email: ['user@example.com', 'jane@example.com'], li_fat_id: 'fat-1' },
    );

    expect(result.ok).toBe(true);
    expect(JSON.parse(bodies[0]).elements[0].user.userIds).toEqual([
      { idType: 'LINKEDIN_FIRST_PARTY_ADS_TRACKING_UUID', idValue: 'fat-1' },
    ]);
    expect(errors).toEqual([
      [
        expect.stringContaining(
          'LinkedIn user data values left out: email (a list under a key that takes one value)',
        ),
        { step: 'destination.linkedin', code: 'not-sent', event: 'page view' },
      ],
    ]);
  });

  it('sends no empty email, so an event with nothing else fails', async () => {
    const { result, bodies } = await send({ email: '  ' });

    expect(bodies).toEqual([]);
    expect(result.ok).toBe(false);
    expect(result.failed?.linkedin?.reason).toMatchObject({
      code: 'missing-input',
    });
  });
});

describe('LinkedIn email behind a consent gate', () => {
  // sha256('person@example.com')
  const person =
    '542d240129883c019e106e3b1b2d3f3cb3537c43c425364de8e951d5a3083345';
  const email: Mapping.Value = {
    key: 'user.email',
    consent: { marketing: true },
  };
  const settings: Settings = {
    accessToken: 's3cr3t',
    conversionRuleId: '12345678',
  };
  const gated: Settings = { ...settings, user_data: { email } };
  const rule = { order: { complete: {} } };
  // sha256('jane@example.com'), an address other than event.user's
  const jane =
    '8c87b489ce35cf2e2f39f80e282cb2e804932a56a213983eeeb428407d43b52d';
  const other: Mapping.Value = {
    key: 'data.email',
    consent: { marketing: true },
  };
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

  it.each<[string, boolean, Config, string[]]>([
    ['granted', true, { settings: gated, mapping: rule }, [person]],
    ['denied', false, { settings: gated, mapping: rule }, []],
    [
      'denied, doNotHash',
      false,
      { settings: { ...gated, doNotHash: ['email'] }, mapping: rule },
      [],
    ],
    ['no user_data', false, { settings, mapping: rule }, [person]],
    ['denied in the rule data', false, inRule({ email }), []],
    ['denied in config.data', false, inData({ email }), []],
    ['granted in the rule data', true, inRule({ email: other }), [jane]],
    ['granted in config.data', true, inData({ email: other }), [jane]],
    [
      'denied in the rule data, another identifier left',
      false,
      inRule({ email, li_fat_id: { value: 'fat-1' } }),
      ['fat-1'],
    ],
    [
      'denied in the rule data, named without a gate in the settings',
      false,
      {
        ...inRule({ email }),
        settings: { ...settings, user_data: { email: 'user.email' } },
      },
      [person],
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
          linkedin: {
            code: destinationLinkedIn,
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
          data: { email: 'jane@example.com' },
          user: { email: 'person@example.com' },
          consent: { marketing },
        }),
      );

      expect(
        bodies.map(
          (body) => JSON.parse(body).elements[0].user.userIds[0].idValue,
        ),
      ).toEqual(sent);
      expect(result.failed?.linkedin?.reason?.code).toBe(
        sent.length ? undefined : 'missing-input',
      );
    },
  );
});
