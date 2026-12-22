import { startFlow } from '@walkeros/collector';
import { createIngest, getEvent } from '@walkeros/core';
import { destinationOpenAIAds } from '..';
import type { Rule, Settings } from '../types';

const settings: Settings = { apiKey: 's3cr3t', pixelId: 'px_abc123' };

/** The user data keys of the one request an order makes under this rule. */
async function sent(rule: Rule): Promise<string[]> {
  const bodies: string[] = [];
  const { collector } = await startFlow({
    destinations: {
      dest: {
        code: destinationOpenAIAds,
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
      source: { type: 'browser', url: 'https://shop.example.com/' },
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
  return Object.keys(JSON.parse(bodies[0]).events[0].user ?? {});
}

it.each<[string, Rule, string[]]>([
  [
    'all without remove',
    { name: 'order_created' },
    ['user_agent', 'ip_address'],
  ],
  [
    'the built-in client IP',
    { name: 'order_created', remove: ['ip_address'] },
    ['user_agent'],
  ],
  [
    'the built-in client IP and user agent',
    { name: 'order_created', remove: ['ip_address', 'user_agent'] },
    [],
  ],
])(
  "a rule's remove holds over what the destination fills in: %s",
  async (_, rule, keys) => {
    expect(await sent(rule)).toEqual(keys);
  },
);
