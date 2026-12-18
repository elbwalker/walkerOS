import type { WalkerOS } from '@walkeros/core';
import { startFlow } from '@walkeros/collector';
import { createEvent, Logger } from '@walkeros/core';
import { destinationTikTok } from '..';
import type { HashKey } from '../hash';
import type { Env, Settings } from '../types';

/**
 * The user TikTok receives when each key of the event data is mapped to the
 * user_data key of the same name, and the ERROR lines written.
 */
async function send(data: WalkerOS.Properties, doNotHash?: HashKey[]) {
  const bodies: string[] = [];
  const errors: unknown[] = [];
  const env: Env = {
    sendServer: async (_url, body) => {
      bodies.push(String(body));
      return { data: { code: 0, message: 'OK' } };
    },
  };
  const settings: Settings = {
    accessToken: 's3cr3t',
    pixelCode: 'PIXEL_CODE',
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
      tiktok: { code: destinationTikTok, config: { settings }, env },
    },
  });

  const result = await collector.push(createEvent({ name: 'page view', data }));
  await collector.command('shutdown');

  expect(result.ok).toBe(true);
  return { user: JSON.parse(bodies[0]).data[0].user, errors };
}

describe('TikTok user hashing', () => {
  const digest = {
    alice: '848a771458438fc2ec420560d769fb9b9b86851ee338ec56517baabd79d3bb4f',
    tiktokPhone:
      '9f7ec22d72092cd3c0b58726ed9c2d91b92e51a3f29837508fb2948bb22dd2fd',
    phone: 'dadb5627eafe593ed1ff20f4c40a3cca26ae122a9805636fd3be3071249631db',
    germanPhone:
      'b4267a2234e2072fa4d2e8d89fbe727c50fc414731d6ecacc2ed3d00f05038d1',
    externalId:
      '9fd04ee71c44e21cddbd6c9eab81e2d21324f0ace8ec10cbb929b3390625fc9e',
    a: '08168cd80dfd534ab0f10af10f1303fe00af2d43ab5c1432360d137f8197e17a',
    b: 'e8f39b3e1382367d6d41ab34dc270d4e7533f978c9e9a775dfe2185b2f96b96c',
    // sha256 of the alice digest itself
    aliceHashed:
      '36672e023663a96e41f7a3c88163eaee4c0d29e787f6bb3329bd49a8249ef440',
  };

  // TikTok's published pairs are the rows of its Parameters page hash table
  // (vendor record example hash-table), cited with the fact each one proves:
  // https://business-api.tiktok.com/portal/docs?id=1771101151059969
  it.each<[string, WalkerOS.Properties, Record<string, unknown>]>([
    // normalization-email
    ['email', { email: ' ALICE_abc@gmail.com ' }, { email: digest.alice }],
    // normalization-phone
    ['phone', { phone: '(+1)2133734253' }, { phone: digest.tiktokPhone }],
    // normalization-external_id
    [
      'external_id',
      { external_id: 'user_123' },
      {
        external_id:
          '80fba0ae1c48e3978e43e4efc365e14e12ea0c830ba8ba5b9a2dafc7e3f2ab8b',
      },
    ],
    // identity-hashed-names
    [
      'first_name',
      { first_name: ' Jane ' },
      {
        first_name:
          '81f8f6dde88365f3928796ec7aa53f72820b06db8664f5fe76a7eb13e24546a2',
      },
    ],
    // identity-hashed-names
    [
      'zip_code',
      { zip_code: '95110' },
      {
        zip_code:
          '383f7fffd99f3b1c3066086bcf991eae7ad543589d12bd792ecb6dc8b5acebc1',
      },
    ],
    // identity-hashed-names
    [
      'zip_code with a space',
      { zip_code: 'M5V 3L9' },
      {
        zip_code:
          '5c850751d57c5d887fe7807d3da801efe7e8faa1f105ea36cdcd913dd32a41c7',
      },
    ],
    // identity-hashed-names: sha256('doe')
    [
      'last_name',
      { last_name: ' Doe ' },
      {
        last_name:
          '799ef92a11af918e3fb741df42934f3b568ed2d93ac1df74f1b8d41a27932a6f',
      },
    ],
    // normalization-phone: sha256('+14255551234')
    [
      'phone in E.164',
      { phone: '+1 (425) 555-1234' },
      {
        phone:
          'c59475d96e9f01d7d18d06cfad84dd02333207f02c0c2c5663ef2782cda0390e',
      },
    ],
    // normalization-phone, no (0) trunk: sha256('+4915123456789')
    [
      'phone with a (0) trunk',
      { phone: '+49 (0)151 23456789' },
      {
        phone:
          '663a4322addcdcc2be9435bfd2505066dc1048b89d33e48f363119f18bdd71e8',
      },
    ],
    // normalization-phone, no leading 0s: sha256('+491701234567')
    [
      'phone with a 00 prefix',
      { phone: '0049 170 1234567' },
      { phone: digest.germanPhone },
    ],
  ])('normalizes as TikTok publishes: %s', async (_, data, expected) => {
    expect((await send(data)).user).toEqual(expected);
  });

  it.each<[string, WalkerOS.Properties, HashKey[], Record<string, unknown>]>([
    [
      'phone_number sent as phone',
      { phone_number: '+14135552671' },
      [],
      { phone: digest.phone },
    ],
    [
      'phone wins over phone_number',
      { phone_number: '+14135552671', phone: '(+1)2133734253' },
      [],
      { phone: digest.tiktokPhone },
    ],
    [
      'external_id trimmed, case kept',
      { external_id: ' User-123 ' },
      [],
      { external_id: digest.externalId },
    ],
    [
      'a list hashed item by item',
      { email: ['a@example.com', ' B@example.com '] },
      [],
      { email: [digest.a, digest.b] },
    ],
    [
      'a value that normalizes to nothing left out',
      { email: '  ', phone: 'n/a', external_id: '', ttp: 'abc123def456' },
      [],
      { ttp: 'abc123def456' },
    ],
    [
      'a SHA-256 digest outside doNotHash hashed like any value',
      { email: digest.alice },
      [],
      { email: digest.aliceHashed },
    ],
    [
      'a doNotHash key sent as mapped',
      { phone: digest.phone },
      ['phone'],
      { phone: digest.phone },
    ],
    [
      'phone_number in doNotHash applies to phone',
      { phone_number: digest.phone },
      ['phone_number'],
      { phone: digest.phone },
    ],
    [
      'clear keys sent as mapped',
      {
        ttp: 'abc123def456',
        ttclid: 'E.C.P.abc123',
        locale: 'en-US',
        city: 'New York',
      },
      [],
      {
        ttp: 'abc123def456',
        ttclid: 'E.C.P.abc123',
        locale: 'en-US',
        city: 'New York',
      },
    ],
  ])('%s', async (_, data, doNotHash, expected) => {
    expect((await send(data, doNotHash)).user).toEqual(expected);
  });

  it('leaves out a phone without its country code and reports it in one ERROR line', async () => {
    const { user, errors } = await send({
      phone: '0151 23456789',
      ttp: 'abc123def456',
    });

    expect(user).toEqual({ ttp: 'abc123def456' });
    expect(errors).toEqual([
      [
        expect.stringContaining(
          'TikTok user data values left out: phone (a national number without country code, or not E.164)',
        ),
        { step: 'destination.tiktok', code: 'not-sent', event: 'page view' },
      ],
    ]);
  });
});
