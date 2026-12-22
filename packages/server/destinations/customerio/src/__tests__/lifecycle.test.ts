import type { WalkerOS } from '@walkeros/core';
import { createEvent } from '@walkeros/core';
import { TrackClient } from 'customerio-node';
import type { Mapping } from '../types';
import { flowWith, recording } from './support';

const anonymous = { session: 's3ss10n' };
const known = { id: 'us3r' };

/** One event through a silent rule with these settings. */
async function run(
  settings: Mapping,
  user: WalkerOS.User,
  customerId = 'user.id',
) {
  const { calls, trackClient } = recording();
  const { push } = await flowWith(
    {
      settings: { customerId },
      mapping: { user: { update: { silent: true, settings } } },
    },
    { trackClient },
  );
  const reason = await push(createEvent({ name: 'user update', user }));
  return { calls, reason };
}

const url = { value: 'https://example.com/pricing' };
const deviceId = { value: 'd3v1c3' };
const platform = { value: 'ios' };

describe('customerio lifecycle calls', () => {
  it.each<[string, string, Mapping, WalkerOS.User]>([
    ['page', 'customerId', { page: { map: { url } } }, anonymous],
    ['page', 'url', { page: { map: { title: url } } }, known],
    ['destroy', 'customerId', { destroy: true }, anonymous],
    ['suppress', 'customerId', { suppress: true }, anonymous],
    ['unsuppress', 'customerId', { unsuppress: true }, anonymous],
    [
      'identify',
      'customerId',
      { identify: { map: { plan: { value: 'free' } } } },
      anonymous,
    ],
    ['identify', 'attributes', { identify: 'user.plan' }, known],
    [
      'addDevice',
      'customerId',
      { addDevice: { map: { deviceId, platform } } },
      anonymous,
    ],
    ['addDevice', 'platform', { addDevice: { map: { deviceId } } }, known],
    [
      'deleteDevice',
      'customerId',
      { deleteDevice: { map: { deviceId } } },
      anonymous,
    ],
    [
      'deleteDevice',
      'deviceId',
      { deleteDevice: { map: { platform } } },
      known,
    ],
    [
      'merge',
      'secondaryId',
      {
        merge: {
          map: {
            primaryType: { value: 'id' },
            primaryId: 'user.id',
            secondaryType: { value: 'email' },
            secondaryId: 'user.email',
          },
        },
      },
      known,
    ],
  ])(
    '%s fails with missing-input without %s',
    async (call, field, settings, user) => {
      const { calls, reason } = await run(settings, user);

      expect(reason).toMatchObject({
        code: 'missing-input',
        message: `Customer.io ${call}: ${field} missing`,
        retryable: false,
      });
      expect(calls).toEqual([]);
    },
  );

  it.each<[string, Mapping, WalkerOS.User, unknown[]]>([
    [
      'deleteDevice',
      { deleteDevice: { map: { deviceId } } },
      known,
      ['deleteDevice', 'us3r', 'd3v1c3'],
    ],
    [
      'merge on an anonymous event',
      {
        merge: {
          map: {
            primaryType: { value: 'id' },
            primaryId: { value: 'us3r' },
            secondaryType: { value: 'email' },
            secondaryId: { value: 'a@example.com' },
          },
        },
      },
      anonymous,
      ['mergeCustomers', 'id', 'us3r', 'email', 'a@example.com'],
    ],
  ])('%s runs', async (_call, settings, user, expected) => {
    const { calls, reason } = await run(settings, user);

    expect(reason).toBeUndefined();
    expect(calls).toEqual([expected]);
  });

  // A profile write beside the deletion can create the person again.
  it.each(['destroy', 'suppress'] as const)(
    '%s sends no settings.identify',
    async (call) => {
      const { calls, trackClient } = recording();
      const { push } = await flowWith(
        {
          settings: { identify: { map: { email: 'user.email' } } },
          mapping: {
            user: { delete: { silent: true, settings: { [call]: true } } },
          },
        },
        { trackClient },
      );
      const user = { ...known, email: 'a@example.com' };

      expect(
        await push(createEvent({ name: 'user delete', user })),
      ).toBeUndefined();
      expect(calls).toEqual([[call, 'us3r']]);
    },
  );

  it.each<[string, Mapping]>([
    ['identify', { identify: { map: { plan: { value: 'free' } } } }],
    ['page', { page: { map: { url } } }],
    ['addDevice', { addDevice: { map: { deviceId, platform } } }],
  ])('destroy beside %s in one rule fails with config', async (call, other) => {
    const { calls, reason } = await run({ destroy: true, ...other }, known);

    expect(reason).toMatchObject({
      code: 'config',
      message: `Customer.io ${call} in a destroy or suppress rule could create the person again`,
      retryable: false,
    });
    expect(calls).toEqual([]);
  });

  // An object in the path would name a person called [object Object].
  it.each(['destroy', 'suppress'] as const)(
    '%s acts on nobody when the mapped customerId is an object',
    async (call) => {
      const { calls, reason } = await run(
        { [call]: true },
        { ...anonymous, account: { id: 'us3r' } },
        'user.account',
      );

      expect(reason).toMatchObject({ code: 'missing-input' });
      expect(calls).toEqual([]);
    },
  );

  it("does not retry a call the SDK's own checks refuse", async () => {
    const { push } = await flowWith(
      {
        mapping: {
          user: {
            merge: {
              silent: true,
              settings: {
                merge: {
                  map: {
                    primaryType: { value: 'user_id' },
                    primaryId: 'user.id',
                    secondaryType: { value: 'email' },
                    secondaryId: { value: 'a@example.com' },
                  },
                },
              },
            },
          },
        },
      },
      { trackClient: new TrackClient('site', 'key') },
    );

    expect(
      await push(createEvent({ name: 'user merge', user: known })),
    ).toMatchObject({
      code: 'missing-input',
      message: 'Customer.io mergeCustomers failed',
      retryable: false,
    });
  });
});
