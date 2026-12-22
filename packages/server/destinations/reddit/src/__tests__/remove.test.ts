import { startFlow } from '@walkeros/collector';
import { createIngest, getEvent } from '@walkeros/core';
import { destinationReddit } from '..';
import type { Rule, Settings } from '../types';

const settings: Settings = {
  accessToken: 's3cr3t',
  pixelId: 'a2_abcdef123456',
  user_data: { email: 'user.email', external_id: 'user.id' },
};

/** The user data keys of the one request an order makes under this rule. */
async function sent(rule: Rule): Promise<string[]> {
  const bodies: string[] = [];
  const { collector } = await startFlow({
    destinations: {
      dest: {
        code: destinationReddit,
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
  return Object.keys(JSON.parse(bodies[0]).events[0].user);
}

it.each<[string, Rule, string[]]>([
  [
    'all without remove',
    {},
    ['ip_address', 'user_agent', 'email', 'external_id'],
  ],
  [
    'a key of settings.user_data',
    { remove: ['user.email'] },
    ['ip_address', 'user_agent', 'external_id'],
  ],
  [
    'the built-in client IP and user agent',
    { remove: ['user.ip_address', 'user.user_agent'] },
    ['email', 'external_id'],
  ],
  ['the whole user data', { remove: ['user'] }, []],
  [
    'a key under user_data, the other name of user',
    { remove: ['user_data.email', 'user_data.ip_address'] },
    ['user_agent', 'external_id'],
  ],
  [
    'a key the rule maps under the other name',
    {
      data: {
        map: {
          user_data: { map: { email: 'user.email' } },
          user: { map: { external_id: 'user.id' } },
        },
      },
      remove: ['user.email', 'user_data.external_id'],
    },
    ['ip_address', 'user_agent'],
  ],
])(
  "a rule's remove holds over what the destination fills in: %s",
  async (_, rule, keys) => {
    expect(await sent(rule)).toEqual(keys);
  },
);
