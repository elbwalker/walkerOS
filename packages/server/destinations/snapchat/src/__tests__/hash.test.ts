import type { WalkerOS } from '@walkeros/core';
import { startFlow } from '@walkeros/collector';
import { createEvent, Logger } from '@walkeros/core';
import { destinationSnapchat } from '..';
import type { HashKey } from '../hash';
import type { Env, Settings } from '../types';

/**
 * The user_data Snapchat receives when each key of the event data is mapped
 * to the user_data key of the same name, and the ERROR lines written.
 */
async function send(data: WalkerOS.Properties, doNotHash?: HashKey[]) {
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
    pixelId: 'YOUR_PIXEL_ID',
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
      snapchat: { code: destinationSnapchat, config: { settings }, env },
    },
  });

  const result = await collector.push(createEvent({ name: 'page view', data }));
  await collector.command('shutdown');

  expect(result.ok).toBe(true);
  return { user_data: JSON.parse(bodies[0]).data[0].user_data, errors };
}

describe('Snapchat user_data hashing', () => {
  // Snap's published pairs from its Parameters page, each cited by the vendor
  // record example it is (hash-*) and the fact it proves (normalize-*):
  // https://developers.snap.com/api/marketing-api/Conversions-API/Parameters
  it.each<[string, WalkerOS.Properties, Record<string, unknown>]>([
    // hash-em-person, normalize-email
    [
      'em',
      { em: 'Person@Example.com' },
      {
        em: '542d240129883c019e106e3b1b2d3f3cb3537c43c425364de8e951d5a3083345',
      },
    ],
    // normalize-email: sha256('john.doe@example.com')
    [
      'em trimmed',
      { em: ' John.Doe@Example.COM ' },
      {
        em: '836f82db99121b3481011f16b49dfa5fbc714a0d1b1b9f784a1ebbbf5b39577f',
      },
    ],
    // hash-ph-uk, normalize-phone
    [
      'ph',
      { ph: '+44 844 412 4653' },
      {
        ph: 'dc008fda46e2e64002cf2f82a4906236282d431c4f75e5b60bfe79fc48546383',
      },
    ],
    // normalize-phone: the 00 before the country code removed
    [
      'ph with a 00 prefix',
      { ph: '0044 844 412 4653' },
      {
        ph: 'dc008fda46e2e64002cf2f82a4906236282d431c4f75e5b60bfe79fc48546383',
      },
    ],
    // normalize-phone: a number's own leading 0 removed, sha256('4915123456789')
    [
      'ph with a (0) trunk',
      { ph: '+49 (0)151 23456789' },
      {
        ph: 'c0f8f0bebbbac96451ee8d8def84a02ae9e34c877775437cb9d458328315afa7',
      },
    ],
    // hash-fn-john, normalize-names
    [
      'fn',
      { fn: 'John' },
      {
        fn: '96d9632f363564cc3032521409cf22a852f2032eec099ed5967c0d000cec607a',
      },
    ],
    // hash-fn-raphael, normalize-names
    [
      'fn in UTF-8',
      { fn: 'Raphaël' },
      {
        fn: 'e74bb89e718fe1e19c422a48382870399f8bf7ca8dfa008739e75b0be76627b7',
      },
    ],
    // hash-ln-andrews, normalize-names
    [
      'ln',
      { ln: 'Andrews' },
      {
        ln: '90aa2608758d2bc747d65079720aba7eef76ccb1b48166a3605908939aa835cd',
      },
    ],
    // hash-ln-kim, normalize-names
    [
      'ln without case',
      { ln: '김' },
      {
        ln: 'a0d5f241aa6fb544e5d26431e2f40a310f0fc260803053038e5c6012ddaa6ce6',
      },
    ],
    // normalize-names: punctuation removed, sha256('obrien')
    [
      'ln with punctuation',
      { ln: "O'Brien" },
      {
        ln: 'b4cb6cb33fe4b865868de825023a1e2790dc12ac01ecc8d7c5afe8254071c8ba',
      },
    ],
    // hash-ge-f
    [
      'ge',
      { ge: 'f' },
      {
        ge: '252f10c83610ebca1a059c0bae8255eba2f95be4d1d7bcfa89d7248a82d9f111',
      },
    ],
    // hash-ct-new-york, normalize-city
    [
      'ct',
      { ct: 'New York' },
      {
        ct: '350c754ba4d38897693aa077ef43072a859d23f613443133fecbbd90a3512ca5',
      },
    ],
    // hash-st-ca, normalize-state
    [
      'st',
      { st: 'CA' },
      {
        st: '6959097001d10501ac7d54c0bdb8db61420f658f2922cc26e46d536119a31126',
      },
    ],
    // hash-zp-94035, normalize-zip
    [
      'zp',
      { zp: '94035' },
      {
        zp: '1794327a4d443904421f5ca1f3d72d0a62ba2f0770d80755ec2220fc0efb052e',
      },
    ],
    // normalize-zip: a U.S. ZIP+4 cut to its first five digits
    [
      'zp as ZIP+4',
      { zp: '94035-1234' },
      {
        zp: '1794327a4d443904421f5ca1f3d72d0a62ba2f0770d80755ec2220fc0efb052e',
      },
    ],
    // hash-country-us, normalize-country
    [
      'country',
      { country: 'US' },
      {
        country:
          '79adb2a2fce5c6ba215fe5f27f532d4e7edbac4b6a5e09e1ef3a08084a904621',
      },
    ],
  ])('normalizes as Snapchat publishes: %s', async (_, data, expected) => {
    expect((await send(data)).user_data).toEqual(expected);
  });

  it.each<[string, WalkerOS.Properties, HashKey[], Record<string, unknown>]>([
    [
      'db and external_id are hashed as mapped',
      { db: '19970216', external_id: 'Cust-42' },
      [],
      {
        db: '01acdbf6ec7b4f478a225f1a246e5d6767eeab1a7ffa17f025265b5b94f40f0c',
        external_id:
          '772b91cabe669ed0525030074170426af10a5688a186c35b19bf5e84305ffdd1',
      },
    ],
    [
      'a list is hashed item by item',
      { em: ['person@example.com', 'user@example.com'] },
      [],
      {
        em: [
          '542d240129883c019e106e3b1b2d3f3cb3537c43c425364de8e951d5a3083345',
          'b4c9a289323b21a01c3e940f150eb9b8c542587f1abfd8f0e1cc1ffc5e475514',
        ],
      },
    ],
    [
      'empty values under hashed keys are left out, others are sent as mapped',
      { em: '', ph: ['', '+44 844 412 4653'], sc_click_id: '' },
      [],
      {
        ph: [
          'dc008fda46e2e64002cf2f82a4906236282d431c4f75e5b60bfe79fc48546383',
        ],
        sc_click_id: '',
      },
    ],
    [
      'doNotHash values and keys it does not hash are sent as mapped',
      {
        em: '542D240129883C019E106E3B1B2D3F3CB3537C43C425364DE8E951D5A3083345',
        sc_click_id: 'click-1',
      },
      ['em'],
      {
        em: '542D240129883C019E106E3B1B2D3F3CB3537C43C425364DE8E951D5A3083345',
        sc_click_id: 'click-1',
      },
    ],
  ])('%s', async (_, data, doNotHash, expected) => {
    expect((await send(data, doNotHash)).user_data).toEqual(expected);
  });

  it('leaves out an unknown key, a list under external_id and a phone without its country code, reported in one ERROR line', async () => {
    const { user_data, errors } = await send({
      email: 'person@example.com',
      external_id: ['Cust-42', 'Cust-43'],
      ph: '0151 23456789',
      em: 'person@example.com',
    });

    expect(user_data).toEqual({
      em: '542d240129883c019e106e3b1b2d3f3cb3537c43c425364de8e951d5a3083345',
    });
    expect(errors).toEqual([
      [
        expect.stringContaining(
          'Snapchat user data keys dropped, not in its key table: email; values left out: external_id (a list under a key that takes one value), ph (a national number without country code, or not E.164)',
        ),
        { step: 'destination.snapchat', code: 'not-sent', event: 'page view' },
      ],
    ]);
  });
});
