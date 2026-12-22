import { startFlow } from '@walkeros/collector';
import { createIngest, getEvent } from '@walkeros/core';
import { destinationLinkedIn } from '..';
import type { Rule, Settings } from '../types';

const settings: Settings = {
  accessToken: 's3cr3t',
  conversionRuleId: '12345678',
  user_data: { li_fat_id: 'user.device', ip: 'user.id' },
};

/** The user id types of the one request an order makes under this rule. */
async function sent(rule: Rule): Promise<string[]> {
  const bodies: string[] = [];
  const { collector } = await startFlow({
    destinations: {
      dest: {
        code: destinationLinkedIn,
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
  return JSON.parse(bodies[0]).elements[0].user.userIds.map(
    ({ idType }: { idType: string }) => idType,
  );
}

it.each<[string, Rule, string[]]>([
  [
    'all without remove',
    {},
    [
      'SHA256_EMAIL',
      'LINKEDIN_FIRST_PARTY_ADS_TRACKING_UUID',
      'PLAINTEXT_IP_ADDRESS',
    ],
  ],
  [
    'a key of settings.user_data',
    { remove: ['user_data.ip'] },
    ['SHA256_EMAIL', 'LINKEDIN_FIRST_PARTY_ADS_TRACKING_UUID'],
  ],
  [
    'the built-in email',
    { remove: ['user_data.email'] },
    ['LINKEDIN_FIRST_PARTY_ADS_TRACKING_UUID', 'PLAINTEXT_IP_ADDRESS'],
  ],
])(
  "a rule's remove holds over what the destination fills in: %s",
  async (_, rule, keys) => {
    expect(await sent(rule)).toEqual(keys);
  },
);
