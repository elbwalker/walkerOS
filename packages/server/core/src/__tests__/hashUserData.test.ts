import type { HashedUserData, Normalizer } from '../hashUserData';
import { hashUserData, leftOutMessage } from '../hashUserData';

const normalizers: Record<string, Normalizer> = {
  em: (value) => value.trim().toLowerCase(),
  ph: Object.assign((value: string) => value.replace(/\D/g, ''), {
    leftOut: 'no digits',
  }),
};

// sha256 of 'user@example.com', 'jane@example.com' and '491701234567'
const user = 'b4c9a289323b21a01c3e940f150eb9b8c542587f1abfd8f0e1cc1ffc5e475514';
const jane = '8c87b489ce35cf2e2f39f80e282cb2e804932a56a213983eeeb428407d43b52d';
const phone =
  '8b47a52ed04d068c3a9c5632b98cec18780a9f9f4099d4f8afe233970ce116fe';

describe('hashUserData', () => {
  it.each<
    [string, object, string[], string[], string[] | undefined, HashedUserData]
  >([
    [
      'normalizes and hashes a key with a normalizer',
      { em: ' User@Example.com ' },
      [],
      [],
      undefined,
      { userData: { em: user }, dropped: [], unknown: [] },
    ],
    [
      'hashes a number as a string',
      { ph: 491701234567 },
      [],
      [],
      undefined,
      { userData: { ph: phone }, dropped: [], unknown: [] },
    ],
    [
      'hashes a list item by item and keeps it a list',
      { em: ['user@example.com', ' JANE@example.com'] },
      [],
      [],
      undefined,
      { userData: { em: [user, jane] }, dropped: [], unknown: [] },
    ],
    [
      'sends a key without a normalizer as mapped',
      { client_ip_address: ' 192.0.2.1 ', fbc: ['fb.1.X'] },
      [],
      [],
      undefined,
      {
        userData: { client_ip_address: ' 192.0.2.1 ', fbc: ['fb.1.X'] },
        dropped: [],
        unknown: [],
      },
    ],
    [
      'sends a doNotHash key as mapped',
      { em: user.toUpperCase(), ph: '+49 170 1234567' },
      ['em'],
      [],
      undefined,
      {
        userData: { em: user.toUpperCase(), ph: phone },
        dropped: [],
        unknown: [],
      },
    ],
    [
      'leaves out undefined, null and empty values under hashed keys',
      { em: '', ph: null },
      [],
      [],
      undefined,
      { userData: {}, dropped: [], unknown: [] },
    ],
    [
      'sends empty values under keys without a normalizer as mapped',
      { client_ip_address: '', fbp: null },
      [],
      [],
      undefined,
      {
        userData: { client_ip_address: '', fbp: null },
        dropped: [],
        unknown: [],
      },
    ],
    [
      'leaves out an empty value under a doNotHash key',
      { em: '', ph: null },
      ['em', 'ph'],
      [],
      undefined,
      { userData: {}, dropped: [], unknown: [] },
    ],
    [
      'leaves out and returns a value that normalizes to nothing',
      { em: '   ', ph: '+--' },
      [],
      [],
      undefined,
      {
        userData: {},
        dropped: ['em (nothing left after normalizing)', 'ph (no digits)'],
        unknown: [],
      },
    ],
    [
      'leaves out empty list items, a list with none left, and returns an item that normalizes to nothing',
      { em: ['', null, ' ', 'user@example.com'], ph: [''] },
      [],
      [],
      undefined,
      {
        userData: { em: [user] },
        dropped: ['em (nothing left after normalizing)'],
        unknown: [],
      },
    ],
    [
      'leaves out and returns a list under a key that takes one value',
      { em: ['user@example.com'], ph: '491701234567', fbc: ['fb.1.X'] },
      ['em'],
      ['em', 'ph', 'fbc'],
      undefined,
      {
        userData: { ph: phone },
        dropped: [
          'em (a list under a key that takes one value)',
          'fbc (a list under a key that takes one value)',
        ],
        unknown: [],
      },
    ],
    [
      'looks normalizers up by own property only',
      { constructor: 'value', toString: 'value' },
      [],
      [],
      undefined,
      {
        userData: { constructor: 'value', toString: 'value' },
        dropped: [],
        unknown: [],
      },
    ],
    [
      'leaves out and returns a key in neither table when clear is given',
      {
        em: 'user@example.com',
        email: 'jane@example.com',
        client_ip_address: '192.0.2.1',
      },
      [],
      [],
      ['client_ip_address'],
      {
        userData: { em: user, client_ip_address: '192.0.2.1' },
        dropped: [],
        unknown: ['email'],
      },
    ],
    [
      'closes the table with an empty clear',
      { fbc: 'fb.1.X' },
      [],
      [],
      [],
      { userData: {}, dropped: [], unknown: ['fbc'] },
    ],
    [
      'reports an unknown key with a list value as unknown, not dropped',
      { email: ['a@example.com'] },
      [],
      ['email'],
      [],
      { userData: {}, dropped: [], unknown: ['email'] },
    ],
    [
      'keeps a clear key with an empty value as mapped',
      { client_ip_address: '' },
      [],
      [],
      ['client_ip_address'],
      { userData: { client_ip_address: '' }, dropped: [], unknown: [] },
    ],
  ])('%s', async (_, userData, doNotHash, oneValue, clear, expected) => {
    expect(
      await hashUserData(userData, normalizers, doNotHash, oneValue, clear),
    ).toEqual(expected);
  });
});

describe('leftOutMessage', () => {
  it.each<[string[], string[], string | undefined]>([
    [[], [], undefined],
    [['email'], [], 'X user data keys dropped, not in its key table: email'],
    [
      [],
      [
        'ph (a list under a key that takes one value)',
        'fn (nothing left after normalizing)',
      ],
      'X user data values left out: ph (a list under a key that takes one value), fn (nothing left after normalizing)',
    ],
    [
      ['email'],
      ['ph (a national number without country code, or not E.164)'],
      'X user data keys dropped, not in its key table: email; values left out: ph (a national number without country code, or not E.164)',
    ],
  ])('unknown %j, dropped %j', (unknown, dropped, expected) => {
    expect(leftOutMessage('X', { unknown, dropped })).toBe(expected);
  });
});
