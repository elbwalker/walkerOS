import { startFlow } from '@walkeros/collector';
import { createIngest, getEvent } from '@walkeros/core';
import { destinationBing } from '..';
import type { Rule, Settings } from '../types';

const settings: Settings = {
  accessToken: 's3cr3t',
  tagId: 'UET-12345',
  user_data: { em: 'user.email', externalId: 'user.id' },
};

/** The user data keys of the one request an order makes under this rule. */
async function sent(rule: Rule): Promise<string[]> {
  const bodies: string[] = [];
  const { collector } = await startFlow({
    destinations: {
      dest: {
        code: destinationBing,
        config: { settings, mapping: { order: { complete: rule } } },
        env: {
          sendServer: async (_url: string, body: string) => {
            bodies.push(body);
            return { data: {} };
          },
        },
      },
    },
  });
  await collector.push(
    getEvent('order complete', {
      user: {
        id: 'us3r',
        email: 'user@example.com',
        phone: '+4917012345678',
        device: 'd3v1c3',
      },
    }),
    {
      ingest: {
        ...createIngest('express'),
        ip: '203.0.113.7',
        userAgent: 'visitor agent',
      },
    },
  );
  expect(bodies).toHaveLength(1);
  return Object.keys(JSON.parse(bodies[0]).data[0].userData);
}

it.each<[string, Rule, string[]]>([
  [
    'all without remove',
    {},
    ['clientIpAddress', 'clientUserAgent', 'em', 'externalId'],
  ],
  [
    'a key of settings.user_data',
    { remove: ['userData.em'] },
    ['clientIpAddress', 'clientUserAgent', 'externalId'],
  ],
  [
    'the built-in client IP and user agent',
    { remove: ['userData.clientIpAddress', 'userData.clientUserAgent'] },
    ['em', 'externalId'],
  ],
  ['the whole user data', { remove: ['userData'] }, []],
  [
    'a key under user_data, the other name of userData',
    { remove: ['user_data.em', 'user_data.clientIpAddress'] },
    ['clientUserAgent', 'externalId'],
  ],
  [
    'a key the rule maps under the other name',
    {
      data: {
        map: {
          user_data: { map: { em: 'user.email' } },
          userData: { map: { externalId: 'user.id' } },
        },
      },
      remove: ['userData.em', 'user_data.externalId'],
    },
    ['clientIpAddress', 'clientUserAgent'],
  ],
])(
  "a rule's remove holds over what the destination fills in: %s",
  async (_, rule, keys) => {
    expect(await sent(rule)).toEqual(keys);
  },
);
