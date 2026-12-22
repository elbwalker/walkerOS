import { startFlow } from '@walkeros/collector';
import { createIngest, getEvent } from '@walkeros/core';
import { destinationDataManager } from '..';
import { examples } from '../dev';
import type { Rule, Settings } from '../types';

const settings: Settings = {
  destinations: [
    {
      operatingAccount: { accountId: '1234567890', accountType: 'GOOGLE_ADS' },
      productDestinationId: '987654321',
    },
    {
      operatingAccount: {
        accountId: '1234567890',
        accountType: 'GOOGLE_ANALYTICS_PROPERTY',
      },
      productDestinationId: 'G-TEST',
    },
  ],
  eventSource: 'OTHER',
  userData: {
    email: 'user.email',
    phone: 'user.phone',
    transactionId: 'data.id',
  },
};

/** The identity a request for an order carries under this rule. */
async function sent(rule: Rule): Promise<string[]> {
  const bodies: string[] = [];
  const { collector } = await startFlow({
    destinations: {
      dest: {
        code: destinationDataManager,
        config: { settings, mapping: { order: { complete: rule } } },
        env: {
          ...examples.env.push,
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
  const [event] = JSON.parse(bodies[0]).events;
  return [
    ...(event.userData?.userIdentifiers ?? []).flatMap(Object.keys),
    ...Object.keys(event.eventDeviceInfo ?? {}),
    ...['userId', 'clientId'].filter((key) => key in event),
    ...(event.additionalEventParameters ?? [])
      .map(({ parameterName }: { parameterName: string }) => parameterName)
      .filter((name: string) => name === 'page_location'),
  ];
}

const all = [
  'emailAddress',
  'phoneNumber',
  'ipAddress',
  'userAgent',
  'userId',
  'clientId',
  'page_location',
];

it.each<[string, string[] | undefined, string[]]>([
  ['nothing without remove', undefined, []],
  ['a key of settings.userData', ['email'], ['emailAddress']],
  [
    'the built-in client IP and user agent',
    ['ipAddress', 'userAgent'],
    ['ipAddress', 'userAgent'],
  ],
  [
    'the built-in user ID, client ID and page URL',
    ['userId', 'clientId', 'params.page_location'],
    ['userId', 'clientId', 'page_location'],
  ],
])(
  "a rule's remove holds over what the destination fills in: %s",
  async (_, remove, gone) => {
    expect(await sent({ remove })).toEqual(
      all.filter((key) => !gone.includes(key)),
    );
  },
);
