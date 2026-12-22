import type { Mapping } from '@walkeros/core';
import { startFlow } from '@walkeros/collector';
import { createIngest, getEvent } from '@walkeros/core';
import { destinationReddit } from '..';
import type { Config, Rules, Settings } from '../types';

// An identifier besides the IP, so a denied event still goes out
const id = { external_id: { value: 'visitor-1' } };
const settings: Settings = {
  accessToken: 's3cr3t',
  pixelId: 'a2_abcdef123456',
  user_data: id,
  // Reddit takes the IP address hashed; compared in clear here
  doNotHash: ['ip_address'],
};
const gate = (key: string): Mapping.Value => ({
  key,
  consent: { marketing: true },
});
const map = {
  ip_address: gate('user.ip'),
  user_agent: gate('user.userAgent'),
};
const rule = (data: Mapping.Map = {}): Rules => ({
  order: { complete: { data: { map: data } } },
});
const visitor = { ip: '203.0.113.7', userAgent: 'visitor agent' };
const mapped = { ip: '198.51.100.2', userAgent: 'mapped agent' };

/** The client IP and user agent of the one request an order makes. */
async function send(config: Config, marketing: boolean) {
  const bodies: string[] = [];
  const { collector } = await startFlow({
    destinations: {
      dest: {
        code: destinationReddit,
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
  [
    'settings.user_data',
    {
      settings: { ...settings, user_data: { ...id, ...map } },
      mapping: rule(),
    },
    {},
  ],
  [
    'config.data.user_data',
    { settings, data: { map: { user_data: { map } } }, mapping: rule() },
    {},
  ],
  [
    'the rule data.user_data',
    { settings, mapping: rule({ user_data: { map } }) },
    {},
  ],
  [
    'config.data.user',
    { settings, data: { map: { user: { map } } }, mapping: rule() },
    {},
  ],
  ['the rule data.user', { settings, mapping: rule({ user: { map } }) }, {}],
  [
    'an ip and a userAgent setting, which stay as configured',
    {
      settings: { ...settings, ip: 'ingest.ip', userAgent: 'ingest.userAgent' },
      mapping: rule({ user_data: { map } }),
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
