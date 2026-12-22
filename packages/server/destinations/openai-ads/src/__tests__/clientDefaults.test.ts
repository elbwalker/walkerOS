import type { Mapping } from '@walkeros/core';
import { startFlow } from '@walkeros/collector';
import { createIngest, getEvent } from '@walkeros/core';
import { destinationOpenAIAds } from '..';
import type { Config, Rules, Settings } from '../types';

const settings: Settings = { apiKey: 's3cr3t', pixelId: 'px_abc123' };
const gate = (key: string): Mapping.Value => ({
  key,
  consent: { marketing: true },
});
const map = {
  ip_address: gate('user.ip'),
  user_agent: gate('user.userAgent'),
};
const rule = (data: Mapping.Map = {}): Rules => ({
  order: {
    complete: {
      name: 'order_created',
      data: { map: { email: 'user.email', ...data } },
    },
  },
});
const visitor = { ip: '203.0.113.7', userAgent: 'visitor agent' };
const mapped = { ip: '198.51.100.2', userAgent: 'mapped agent' };

/** The client IP and user agent of the one request an order makes. */
async function send(config: Config, marketing: boolean) {
  const bodies: string[] = [];
  const { collector } = await startFlow({
    destinations: {
      dest: {
        code: destinationOpenAIAds,
        config,
        env: {
          sendServer: async (_url: string, body: string) => {
            bodies.push(body);
            return { data: { requestId: 'r-1' } };
          },
        },
      },
    },
  });
  await collector.push(
    getEvent('order complete', {
      user: { email: 'user@example.com', ...mapped },
      consent: { marketing },
      source: {
        type: 'express',
        platform: 'server',
        url: 'https://shop.example.com/x',
      },
    }),
    { ingest: { ...createIngest('express'), ...visitor } },
  );
  expect(bodies).toHaveLength(1);
  const { ip_address: ip, user_agent: userAgent } = JSON.parse(bodies[0])
    .events[0].user;
  return JSON.parse(JSON.stringify({ ip, userAgent }));
}

it.each<[string, Config, object]>([
  ['config.data', { settings, data: { map: map }, mapping: rule() }, {}],
  ['the rule data', { settings, mapping: rule(map) }, {}],
  [
    'an ip and a userAgent setting, which stay as configured',
    {
      settings: { ...settings, ip: 'ingest.ip', userAgent: 'ingest.userAgent' },
      mapping: rule(map),
    },
    visitor,
  ],
])(
  'the default client IP and user agent yield to a mapping that names them (%s)',
  async (_, config, denied) => {
    expect(await send(config, false)).toEqual(denied);
    expect(await send(config, true)).toEqual(mapped);
  },
);
