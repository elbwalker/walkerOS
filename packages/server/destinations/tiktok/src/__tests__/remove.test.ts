import { startFlow } from '@walkeros/collector';
import { createIngest, getEvent } from '@walkeros/core';
import { destinationTikTok } from '..';
import type { Rule, Settings } from '../types';

const settings: Settings = {
  accessToken: 's3cr3t',
  pixelCode: 'C0ABC123',
  user_data: { email: 'user.email', phone_number: 'user.phone' },
};

/** The user data keys of the one request an order makes under this rule. */
async function sent(rule: Rule): Promise<string[]> {
  const bodies: string[] = [];
  const { collector } = await startFlow({
    destinations: {
      dest: {
        code: destinationTikTok,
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
  return Object.keys(JSON.parse(bodies[0]).data[0].user ?? {});
}

it.each<[string, Rule, string[]]>([
  ['all without remove', {}, ['ip', 'user_agent', 'email', 'phone']],
  [
    'a key of settings.user_data',
    { remove: ['user_data.email'] },
    ['ip', 'user_agent', 'phone'],
  ],
  [
    'the built-in client IP and user agent',
    { remove: ['user_data.ip', 'user_data.user_agent'] },
    ['email', 'phone'],
  ],
  ['the whole user data', { remove: ['user_data'] }, []],
  [
    'the phone mapped as phone_number',
    { remove: ['user_data.phone'] },
    ['ip', 'user_agent', 'email'],
  ],
  [
    'phone_number',
    { remove: ['user_data.phone_number'] },
    ['ip', 'user_agent', 'email'],
  ],
])(
  "a rule's remove holds over what the destination fills in: %s",
  async (_, rule, keys) => {
    expect(await sent(rule)).toEqual(keys);
  },
);
