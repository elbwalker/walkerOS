import { startFlow } from '@walkeros/collector';
import { createIngest, getEvent } from '@walkeros/core';
import { destinationTwitter } from '..';
import type { Rule, Settings } from '../types';

const settings: Settings = {
  pixelId: 'o8z6j',
  eventId: 'tw-o8z6j-o8z21',
  consumerKey: 'key',
  consumerSecret: 'secret',
  accessToken: 'token',
  accessTokenSecret: 'tokenSecret',
  user_data: { twclid: 'user.device' },
};

/** The identifiers of the one request an order makes under this rule. */
async function sent(rule: Rule): Promise<string[]> {
  const bodies: string[] = [];
  const { collector } = await startFlow({
    destinations: {
      dest: {
        code: destinationTwitter,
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
  return JSON.parse(bodies[0]).conversions[0].identifiers.flatMap(Object.keys);
}

it.each<[string, Rule, string[]]>([
  [
    'all without remove',
    {},
    [
      'hashed_email',
      'hashed_phone_number',
      'twclid',
      'ip_address',
      'user_agent',
    ],
  ],
  [
    'a key of settings.user_data',
    { remove: ['user_data.twclid'] },
    ['hashed_email', 'hashed_phone_number', 'ip_address', 'user_agent'],
  ],
  [
    'the built-in email and phone',
    { remove: ['user_data.email', 'user_data.phone'] },
    ['twclid', 'ip_address', 'user_agent'],
  ],
  [
    'the built-in client IP and user agent',
    { remove: ['user_data.ip_address', 'user_data.user_agent'] },
    ['hashed_email', 'hashed_phone_number', 'twclid'],
  ],
])(
  "a rule's remove holds over what the destination fills in: %s",
  async (_, rule, keys) => {
    expect(await sent(rule)).toEqual(keys);
  },
);
