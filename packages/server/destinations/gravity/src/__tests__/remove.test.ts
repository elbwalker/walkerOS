import { startFlow } from '@walkeros/collector';
import { createIngest, getEvent } from '@walkeros/core';
import { destinationGravity } from '..';
import type { Rule, Settings } from '../types';

const settings: Settings = { apiKey: 's3cr3t' };

/** The user data keys of the one request an order makes under this rule. */
async function sent(rule: Rule): Promise<string[]> {
  const bodies: string[] = [];
  const { collector } = await startFlow({
    destinations: {
      dest: {
        code: destinationGravity,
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
  return Object.keys(JSON.parse(bodies[0]).data[0].user_data);
}

it.each<[string, Rule, string[]]>([
  ['all without remove', {}, ['client_ip_address', 'client_user_agent']],
  ['the built-in client IP', { remove: ['ip_address'] }, ['client_user_agent']],
  [
    "the built-in values under Gravity's names",
    { remove: ['user_data.client_ip_address', 'user_data.client_user_agent'] },
    [],
  ],
])(
  "a rule's remove holds over what the destination fills in: %s",
  async (_, rule, keys) => {
    expect(await sent(rule)).toEqual(keys);
  },
);
