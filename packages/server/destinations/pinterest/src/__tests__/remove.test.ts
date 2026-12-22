import { startFlow } from '@walkeros/collector';
import { createIngest, getEvent } from '@walkeros/core';
import { destinationPinterest } from '..';
import type { Rule, Settings } from '../types';

const settings: Settings = {
  accessToken: 's3cr3t',
  adAccountId: '123456789',
  user_data: { em: { set: ['user.email'] }, external_id: { set: ['user.id'] } },
};

/** The user data of the one request an order makes under this rule. */
async function sent(rule: Rule): Promise<Record<string, unknown>> {
  const bodies: string[] = [];
  const { collector } = await startFlow({
    destinations: {
      dest: {
        code: destinationPinterest,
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
  return JSON.parse(bodies[0]).data[0].user_data;
}

it.each<[string, Rule, string[]]>([
  [
    'all without remove',
    {},
    ['client_ip_address', 'client_user_agent', 'em', 'external_id'],
  ],
  [
    'a key of settings.user_data',
    { remove: ['user_data.em'] },
    ['client_ip_address', 'client_user_agent', 'external_id'],
  ],
  [
    'the built-in client IP and user agent',
    { remove: ['user_data.client_ip_address', 'user_data.client_user_agent'] },
    ['em', 'external_id'],
  ],
  ['the whole user data', { remove: ['user_data'] }, []],
])(
  "a rule's remove holds over what the destination fills in: %s",
  async (_, rule, keys) => {
    expect(Object.keys(await sent(rule))).toEqual(keys);
  },
);

it('removes one item of a mapped list once', async () => {
  const em = { set: [{ value: 'a@example.com' }, { value: 'b@example.com' }] };
  const { em: left } = await sent({
    data: { map: { user_data: { map: { em } } } },
    remove: ['user_data.em.0'],
  });
  expect(left).toHaveLength(1);
});
