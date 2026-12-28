import type { Logger, Mapping, WalkerOS } from '@walkeros/core';
import { startFlow } from '@walkeros/collector';
import { clone, getEvent, isObject, Level } from '@walkeros/core';
import { destinationGtag, resetConsentState } from '..';
import { examples } from '../dev';
import type { AdsMapping, AdsSettings, Env, Settings } from '../types';

/** A gtag that records its calls, in an env of its own. */
function gtagEnv(): { calls: unknown[][]; env: Env } {
  const calls: unknown[][] = [];
  const env: Env = clone(examples.env.push);
  env.window.gtag = jest.fn((...args: unknown[]) => {
    calls.push(args);
  });
  return { calls, env };
}

/** The flow's log lines at `level`. */
function linesAt(level: Level) {
  const lines: Array<[string, unknown]> = [];
  const handler: Logger.Handler = (at, message, context) => {
    if (at === level) lines.push([message, context]);
  };
  return { lines, logger: { level, handler } };
}

const startsWith = (text: string) =>
  expect.stringMatching(new RegExp(`^${text.replace(/[.+()]/g, '\\$&')}`));

const conversions = (calls: unknown[][]) =>
  calls.filter(
    ([command, name]) => command === 'event' && name === 'conversion',
  );

const userDataSets = (calls: unknown[][]) =>
  calls.filter(([command, name]) => command === 'set' && name === 'user_data');

/**
 * The user_data Google's script holds at each conversion: a set merges into
 * what it holds, so `{}` clears nothing and only null or undefined does.
 */
function userDataAtConversions(calls: unknown[][]): unknown[] {
  let held: WalkerOS.AnyObject | undefined;
  return calls.flatMap(([command, target, value]) => {
    if (command === 'event') return [held];
    if (command !== 'set') return [];
    const params = isObject(target) ? target : { [String(target)]: value };
    if ('user_data' in params)
      held = isObject(params.user_data)
        ? { ...held, ...params.user_data }
        : undefined;
    return [];
  });
}

const order = getEvent('order complete', { id: 'ev-1' });

describe('Google Ads conversions', () => {
  beforeEach(() => {
    resetConsentState();
  });

  it.each<[string, WalkerOS.Event, string[]]>([
    ['a GA4 rule with a name only', getEvent('product view'), []],
    ['a rule with a label only', order, ['AW-1/PURCHASE']],
    ['a rule with a name and a label', getEvent('product add'), ['AW-1/CART']],
  ])(
    'sends a conversion only for a rule with ads.label: %s',
    async (_, event, sendTo) => {
      const { calls, env } = gtagEnv();
      const { lines, logger } = linesAt(Level.DEBUG);
      const { elb } = await startFlow({
        logger,
        destinations: {
          gtag: {
            code: { ...destinationGtag, env },
            config: {
              settings: {
                ga4: { measurementId: 'G-X' },
                ads: { conversionId: 'AW-1' },
              },
              mapping: {
                product: {
                  view: { name: 'view_item' },
                  add: {
                    name: 'add_to_cart',
                    settings: { ads: { label: 'CART' } },
                  },
                },
                order: {
                  complete: { settings: { ads: { label: 'PURCHASE' } } },
                },
              },
            },
          },
        },
      });

      const result = await elb(event);

      expect(result.ok).toBe(true);
      expect(conversions(calls).map(([, , params]) => params)).toEqual(
        sendTo.map((send_to) => expect.objectContaining({ send_to })),
      );
      const hint = lines.filter(([message]) =>
        message.startsWith('Google Ads sends no conversion'),
      );
      expect(hint).toEqual(
        sendTo.length
          ? []
          : [
              [
                'Google Ads sends no conversion: the rule has a name but no ads.label',
                expect.anything(),
              ],
            ],
      );
    },
  );

  it("a conversion never carries the previous buyer's user data", async () => {
    const { calls, env } = gtagEnv();
    const { elb } = await startFlow({
      destinations: {
        gtag: {
          code: { ...destinationGtag, env },
          config: {
            settings: {
              ads: {
                conversionId: 'AW-1',
                enhancedConversions: {
                  email: 'data.email',
                  phone_number: 'data.phone',
                },
              },
            },
            mapping: {
              order: {
                complete: { settings: { ads: { label: 'PURCHASE' } } },
              },
            },
          },
        },
      },
    });

    for (const data of [
      { email: 'a@example.com', phone: '+491701234567' },
      { email: 'b@example.com' },
      {},
    ])
      await elb(getEvent('order complete', { data }));

    expect(userDataAtConversions(calls)).toEqual([
      { email: 'a@example.com', phone_number: '+491701234567' },
      { email: 'b@example.com' },
      undefined,
    ]);
  });

  const EC: AdsSettings = {
    conversionId: 'AW-1',
    enhancedConversions: { email: 'user.email' },
  };

  it.each<[string, Settings, Settings, unknown[]]>([
    [
      'enhanced conversions beside a conversion without',
      { ads: EC },
      { ads: { conversionId: 'AW-2' } },
      [
        [
          'Google Ads user_data is page-wide, shared with another gtag destination',
          expect.objectContaining({ other: 'gtag' }),
        ],
      ],
    ],
    ['both with enhanced conversions', { ads: EC }, { ads: EC }, []],
    ['beside GA4 only', { ads: EC }, { ga4: { measurementId: 'G-X' } }, []],
  ])(
    'warns once when another gtag destination shares user_data: %s',
    async (_, gtag, gtagB, warns) => {
      const { env } = gtagEnv();
      const { lines, logger } = linesAt(Level.WARN);
      const { elb } = await startFlow({
        logger,
        destinations: {
          gtag: {
            code: { ...destinationGtag, env },
            config: { settings: gtag },
          },
          gtag_b: {
            code: { ...destinationGtag, env },
            config: { settings: gtagB },
          },
        },
      });

      await elb(getEvent('page view'));

      expect(
        lines.filter(([message]) => message.startsWith('Google Ads user_data')),
      ).toEqual(warns);
    },
  );

  it.each<[string, Partial<AdsSettings>, Mapping.Map, unknown, string[]]>([
    [
      'no currency',
      {},
      {},
      { send_to: 'AW-1/PURCHASE', transaction_id: 'ev-1', value: 462 },
      ['Google Ads conversion has a value but no currency'],
    ],
    [
      'a set currency',
      { currency: 'USD' },
      {},
      {
        send_to: 'AW-1/PURCHASE',
        transaction_id: 'ev-1',
        currency: 'USD',
        value: 462,
      },
      [],
    ],
    [
      'a mapped transaction_id',
      { currency: 'USD' },
      { transaction_id: 'data.id' },
      {
        send_to: 'AW-1/PURCHASE',
        transaction_id: '0rd3r1d',
        currency: 'USD',
        value: 462,
      },
      [],
    ],
    [
      'a national phone number',
      {
        currency: 'USD',
        enhancedConversions: { phone_number: { value: '0170 1234567' } },
      },
      {},
      {
        send_to: 'AW-1/PURCHASE',
        transaction_id: 'ev-1',
        currency: 'USD',
        value: 462,
      },
      ['Enhanced conversions phone_number is not E.164 (no leading +)'],
    ],
    [
      'an E.164 phone number',
      {
        currency: 'USD',
        enhancedConversions: { phone_number: { value: '+491701234567' } },
      },
      {},
      {
        send_to: 'AW-1/PURCHASE',
        transaction_id: 'ev-1',
        currency: 'USD',
        value: 462,
      },
      [],
    ],
  ])(
    'sends the conversion as configured and informs: %s',
    async (_, ads, map, params, warns) => {
      const { calls, env } = gtagEnv();
      const { lines, logger } = linesAt(Level.WARN);
      const { elb } = await startFlow({
        logger,
        destinations: {
          gtag: {
            code: { ...destinationGtag, env },
            config: {
              settings: { ads: { conversionId: 'AW-1', ...ads } },
              mapping: {
                order: {
                  complete: {
                    settings: { ads: { label: 'PURCHASE' } },
                    data: { map: { value: 'data.value', ...map } },
                  },
                },
              },
            },
          },
        },
      });

      const result = await elb(order);

      expect(result.ok).toBe(true);
      expect(conversions(calls)).toEqual([['event', 'conversion', params]]);
      const phone = ads.enhancedConversions?.phone_number;
      if (phone)
        expect(userDataSets(calls)).toEqual([
          ['set', 'user_data', { phone_number: expect.any(String) }],
        ]);
      expect(lines.map(([message]) => message)).toEqual(warns.map(startsWith));
    },
  );

  const items: Mapping.Map = { items: { set: [{ map: { id: 'data.id' } }] } };
  const cart: Mapping.Map = { ...items, aw_merchant_id: { value: 98765 } };
  const DROPPED = [
    'Google Ads drops the cart data: the rule has no ads.purchase',
  ];

  it.each<[string, AdsMapping, Mapping.Map, string, string[]]>([
    ['on, with cart data', { purchase: true }, cart, 'purchase', []],
    ['on, without products', { purchase: true }, {}, 'purchase', []],
    ['not set, with cart data', {}, cart, 'conversion', DROPPED],
    ['off, with cart data', { purchase: false }, cart, 'conversion', DROPPED],
    ['not set, with items GA4 may use', {}, items, 'conversion', []],
  ])(
    'only ads.purchase picks the event name, never the data: %s',
    async (_, ads, map, name, warns) => {
      const { calls, env } = gtagEnv();
      const { lines, logger } = linesAt(Level.WARN);
      const { elb } = await startFlow({
        logger,
        destinations: {
          gtag: {
            code: { ...destinationGtag, env },
            config: {
              settings: { ads: { conversionId: 'AW-1' } },
              mapping: {
                order: {
                  complete: {
                    settings: { ads: { label: 'PURCHASE', ...ads } },
                    data: { map },
                  },
                },
              },
            },
          },
        },
      });

      const result = await elb(order);

      expect(result.ok).toBe(true);
      expect(calls.filter(([command]) => command === 'event')).toEqual([
        [
          'event',
          name,
          {
            send_to: 'AW-1/PURCHASE',
            transaction_id: 'ev-1',
            ...('items' in map ? { items: [{ id: '0rd3r1d' }] } : {}),
            ...('aw_merchant_id' in map ? { aw_merchant_id: 98765 } : {}),
          },
        ],
      ]);
      expect(lines.map(([message]) => message)).toEqual(warns.map(startsWith));
    },
  );
});
