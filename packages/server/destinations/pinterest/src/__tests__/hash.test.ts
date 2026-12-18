import type { WalkerOS } from '@walkeros/core';
import { startFlow } from '@walkeros/collector';
import { createEvent, Logger } from '@walkeros/core';
import { destinationPinterest } from '..';
import type { HashKey } from '../hash';
import type { Env, Settings } from '../types';

/**
 * The user_data Pinterest receives when each key of the event data is mapped
 * to the user_data key of the same name, and the ERROR lines written.
 */
async function send(data: WalkerOS.Properties, doNotHash?: HashKey[]) {
  const bodies: string[] = [];
  const errors: unknown[] = [];
  const env: Env = {
    sendServer: async (_url, body) => {
      bodies.push(String(body));
      return {
        data: {
          num_events_received: 1,
          num_events_processed: 1,
          events: [{ status: 'processed' }],
        },
      };
    },
  };
  const settings: Settings = {
    accessToken: 's3cr3t',
    adAccountId: '123456789',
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
      pinterest: { code: destinationPinterest, config: { settings }, env },
    },
  });

  const result = await collector.push(createEvent({ name: 'page view', data }));
  await collector.command('shutdown');

  expect(result.ok).toBe(true);
  return { user_data: JSON.parse(bodies[0]).data[0].user_data, errors };
}

describe('Pinterest user_data hashing', () => {
  // Pinterest's normalization per key, each row cited by the vendor record
  // fact it proves. Its only published input and digest pair that follows its
  // own rules is zp 99999 (example openapi-full-request-example); its ge,
  // country and st examples hash 'male', 'US' and 'CA' against its parameter
  // table, so these rows follow the table (lowercase):
  // https://raw.githubusercontent.com/pinterest/api-description/main/v5/openapi.yaml
  it.each<[string, WalkerOS.Properties, Record<string, unknown>]>([
    // em-normalization: sha256('user@example.com')
    [
      'em',
      { em: ' User@Example.com ' },
      {
        em: 'b4c9a289323b21a01c3e940f150eb9b8c542587f1abfd8f0e1cc1ffc5e475514',
      },
    ],
    // ph-normalization: sha256('491701234567')
    [
      'ph',
      { ph: '+49 170 1234567' },
      {
        ph: '8b47a52ed04d068c3a9c5632b98cec18780a9f9f4099d4f8afe233970ce116fe',
      },
    ],
    // ph-normalization: the 00 prefix and the (0) trunk are no part of the
    // country code, area code and number, sha256('4915123456789')
    [
      'ph with a 00 prefix and a (0) trunk',
      { ph: '0049 (0)151 23456789' },
      {
        ph: 'c0f8f0bebbbac96451ee8d8def84a02ae9e34c877775437cb9d458328315afa7',
      },
    ],
    // ph-normalization: sha256('4915123456789')
    [
      'ph with a (0) trunk',
      { ph: '+49 (0)151 23456789' },
      {
        ph: 'c0f8f0bebbbac96451ee8d8def84a02ae9e34c877775437cb9d458328315afa7',
      },
    ],
    // name-normalization: sha256('mary'), sha256('obrien')
    [
      'fn and ln',
      { fn: 'Mary', ln: 'OBrien' },
      {
        fn: '6915771be1c5aa0c886870b6951b03d7eafc121fea0e80a5ea83beb7c449f4ec',
        ln: 'b4cb6cb33fe4b865868de825023a1e2790dc12ac01ecc8d7c5afe8254071c8ba',
      },
    ],
    // ct-normalization: sha256('newyork')
    [
      'ct',
      { ct: 'New York.' },
      {
        ct: '350c754ba4d38897693aa077ef43072a859d23f613443133fecbbd90a3512ca5',
      },
    ],
    // zp-normalization, openapi-full-request-example: sha256('99999')
    [
      'zp',
      { zp: '99999' },
      {
        zp: 'fd5f56b40a79a385708428e7b32ab996a681080a166a2206e750eb4819186145',
      },
    ],
    // zp-normalization: sha256('94035')
    [
      'zp digits only',
      { zp: '94035 ' },
      {
        zp: '1794327a4d443904421f5ca1f3d72d0a62ba2f0770d80755ec2220fc0efb052e',
      },
    ],
    // ge-normalization: sha256('f')
    [
      'ge',
      { ge: 'Female' },
      {
        ge: '252f10c83610ebca1a059c0bae8255eba2f95be4d1d7bcfa89d7248a82d9f111',
      },
    ],
    // db-normalization: sha256('19970216')
    [
      'db',
      { db: '1997-02-16' },
      {
        db: '01acdbf6ec7b4f478a225f1a246e5d6767eeab1a7ffa17f025265b5b94f40f0c',
      },
    ],
    // st-normalization, country-normalization: sha256('ny'), sha256('us')
    [
      'st and country',
      { st: 'NY', country: 'US' },
      {
        st: '1b06e2003f8420d6fa42badd8f77ec0f706b976b7a48b13c567dc5a559681683',
        country:
          '79adb2a2fce5c6ba215fe5f27f532d4e7edbac4b6a5e09e1ef3a08084a904621',
      },
    ],
  ])('normalizes as Pinterest publishes: %s', async (_, data, expected) => {
    expect((await send(data)).user_data).toEqual(expected);
  });

  it.each<[string, WalkerOS.Properties, HashKey[], Record<string, unknown>]>([
    [
      'external_id and hashed_maids are hashed as mapped',
      { external_id: 'Cust-42', hashed_maids: 'test-maid' },
      [],
      {
        external_id:
          '772b91cabe669ed0525030074170426af10a5688a186c35b19bf5e84305ffdd1',
        hashed_maids:
          'ffb3c3747c73f96b542908130a49dad94b4724a5fb5da4b329120abfa6d22867',
      },
    ],
    [
      'a list is hashed item by item',
      { em: ['user@example.com', 'jane@example.com'] },
      [],
      {
        em: [
          'b4c9a289323b21a01c3e940f150eb9b8c542587f1abfd8f0e1cc1ffc5e475514',
          '8c87b489ce35cf2e2f39f80e282cb2e804932a56a213983eeeb428407d43b52d',
        ],
      },
    ],
    [
      'empty values under hashed keys are left out, others are sent as mapped',
      { em: '', ph: ['', '+49 170 1234567'], client_user_agent: '' },
      [],
      {
        ph: [
          '8b47a52ed04d068c3a9c5632b98cec18780a9f9f4099d4f8afe233970ce116fe',
        ],
        client_user_agent: '',
      },
    ],
    [
      'doNotHash values and keys it does not hash are sent as mapped',
      {
        external_id:
          '772B91CABE669ED0525030074170426AF10A5688A186C35B19BF5E84305FFDD1',
        client_user_agent: 'Mozilla/5.0',
      },
      ['external_id'],
      {
        external_id:
          '772B91CABE669ED0525030074170426AF10A5688A186C35B19BF5E84305FFDD1',
        client_user_agent: 'Mozilla/5.0',
      },
    ],
  ])('%s', async (_, data, doNotHash, expected) => {
    expect((await send(data, doNotHash)).user_data).toEqual(expected);
  });

  it('leaves out a phone without its country code and reports it in one ERROR line', async () => {
    const { user_data, errors } = await send({
      ph: '0151 23456789',
      client_user_agent: 'Mozilla/5.0',
    });

    expect(user_data).toEqual({ client_user_agent: 'Mozilla/5.0' });
    expect(errors).toEqual([
      [
        expect.stringContaining(
          'Pinterest user data values left out: ph (a national number without country code, or not E.164)',
        ),
        { step: 'destination.pinterest', code: 'not-sent', event: 'page view' },
      ],
    ]);
  });
});
