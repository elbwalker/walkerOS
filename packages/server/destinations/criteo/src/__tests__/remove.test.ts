import { startFlow } from '@walkeros/collector';
import { createIngest, getEvent } from '@walkeros/core';
import { destinationCriteo } from '..';
import type { Rule, Settings } from '../types';

const settings: Settings = {
  partnerId: '12345',
  callerId: 'c4ll3r',
  user_data: { email: 'user.email', retailer_visitor_id: 'user.device' },
};

/** The user keys of the one request an order makes under this rule. */
async function sent(rule: Rule): Promise<string[]> {
  const bodies: string[] = [];
  const { collector } = await startFlow({
    destinations: {
      dest: {
        code: destinationCriteo,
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
  const { id, ...body } = JSON.parse(bodies[0]);
  return ['email', 'retailer_visitor_id', 'ip', 'user_agent'].filter(
    (key) => key in id || key in body,
  );
}

it.each<[string, Rule, string[]]>([
  [
    'all without remove',
    {},
    ['email', 'retailer_visitor_id', 'ip', 'user_agent'],
  ],
  [
    'a key of settings.user_data',
    { remove: ['user_data.email'] },
    ['retailer_visitor_id', 'ip', 'user_agent'],
  ],
  [
    'the built-in client IP and user agent',
    { remove: ['user_data.ip', 'user_data.user_agent'] },
    ['email', 'retailer_visitor_id'],
  ],
  ['the whole user data', { remove: ['user_data'] }, []],
])(
  "a rule's remove holds over what the destination fills in: %s",
  async (_, rule, keys) => {
    expect(await sent(rule)).toEqual(keys);
  },
);
