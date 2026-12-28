import type { Logger, WalkerOS } from '@walkeros/core';
import { startFlow } from '@walkeros/collector';
import { getEvent, isObject } from '@walkeros/core';
import { destinationGtag, resetConsentState } from '../index';
import type { Config, Env, Rule } from '../types';

const DC = 'DC-1234567';
const DC2 = 'DC-7654321';
const AW = 'AW-123456789';
const floodlight = { advertiserId: DC };
const email = { enhancedConversions: { email: 'user.email' } };

/**
 * Behaves like Google's script and records the hits it makes: it answers
 * nothing, keeps a `user_data` that was set for the page, merges a second one
 * into it, prefers the one on the event, drops an address it cannot read, and
 * routes an event without `send_to` to every id in the default group.
 */
function google() {
  const hits: Record<string, unknown>[] = [];
  const calls: unknown[][] = [];
  const defaultGroup: unknown[] = [];
  let pageUser: Record<string, unknown> = {};
  const gtag = (...args: unknown[]) => {
    calls.push(args);
    const [command, name, params] = args;
    if (command === 'config' && !(isObject(params) && params.groups))
      defaultGroup.push(name);
    if (command === 'set') {
      const set = isObject(name) ? name : { [String(name)]: params };
      if ('user_data' in set)
        pageUser = isObject(set.user_data)
          ? { ...pageUser, ...set.user_data }
          : {};
    }
    if (command !== 'event' || !isObject(params)) return;
    const { send_to = defaultGroup, user_data = pageUser } = params;
    for (const target of [send_to].flat())
      if (
        /^DC-\d+(\/[^/+]+\/[^/+]+\+(standard|unique|per_session|transactions|items_sold))?$/i.test(
          String(target),
        )
      )
        hits.push({ ...params, name, send_to: target, user_data });
  };
  return { hits, calls, gtag };
}

/** The real destination through a real collector; only Google is a stand-in. */
async function run(
  configs: Record<string, Config>,
  ...events: WalkerOS.Event[]
) {
  resetConsentState();
  const { hits, calls, gtag } = google();
  const lines: string[] = [];
  const handler: Logger.Handler = (level, message, context) => {
    if (level < 2 || message.startsWith('Floodlight'))
      lines.push(`${level} ${message} ${JSON.stringify(context)}`);
  };
  const env: Env = { window: { dataLayer: [], gtag } };
  const { elb } = await startFlow({
    logger: { level: 'DEBUG', handler },
    destinations: Object.fromEntries(
      Object.entries(configs).map(([id, config]) => [
        id,
        { code: { ...destinationGtag, env }, config },
      ]),
    ),
  });
  const results = [];
  for (const event of events) results.push(await elb(event));
  return { hits, calls, lines, results, elb, gtag };
}

const to = (activity: string | string[], ads?: { label: string }) => ({
  floodlight: { activity },
  ads,
});
const one = (rule: Rule, settings: Config['settings'] = {}) => ({
  gtag: {
    settings: { floodlight, ...settings },
    mapping: { order: { complete: rule } },
  },
});
const order = (user: WalkerOS.User = {}, data: WalkerOS.Properties = {}) =>
  getEvent('order complete', { id: 'aaaabbbbccccdddd', user, data });
const SALE = 'sales/purch0+transactions';
const PAGE = 'views/allpa0+standard';

describe('Floodlight', () => {
  it.each([
    ['standard', {}],
    ['unique', {}],
    ['per_session', { session_id: 's3ss10n' }],
    ['transactions', { transaction_id: 'aaaabbbbccccdddd' }],
    ['Transactions', { transaction_id: 'aaaabbbbccccdddd' }],
    ['items_sold', { transaction_id: 'aaaabbbbccccdddd' }],
  ])('gives the counting method %s its defaults only', async (method, own) => {
    const { hits } = await run(
      one({
        settings: to('g/a+' + method),
        data: { map: { value: { value: 1 }, quantity: { value: 1 } } },
      }),
      order({ session: 's3ss10n' }),
    );
    expect(hits).toEqual([
      {
        name: 'floodlight',
        send_to: `${DC}/g/a+${method}`,
        value: 1,
        quantity: 1,
        user_data: {},
        ...own,
      },
    ]);
  });

  it('lets a mapped value win over a default', async () => {
    const mapped = { value: 1, transaction_id: 'T1', session_id: 'S1' };
    const { hits } = await run(
      one({
        settings: to(['g/a+transactions', 'g/b+per_session']),
        data: { value: mapped },
      }),
      order({ session: 's3ss10n' }),
    );
    expect(hits).toEqual([
      expect.objectContaining(mapped),
      expect.objectContaining(mapped),
    ]);
  });

  it.each<[string, Record<string, WalkerOS.Property>, string]>([
    ['transactions', {}, 'value (no number)'],
    ['transactions', { value: '' }, 'value (no number)'],
    ['transactions', { value: '12,50' }, 'value (no number)'],
    ['items_sold', { value: 1, quantity: 0 }, 'quantity (no number above 0)'],
    ['per_session', {}, 'session_id (missing)'],
    ['per_session', { session_id: '' }, 'session_id (missing)'],
    [
      'transactions',
      { value: 1, transaction_id: '' },
      'transaction_id (not only letters and digits)',
    ],
    [
      'transactions',
      { value: 1, transaction_id: 'T-1' },
      'transaction_id (not only letters and digits)',
    ],
    ['standard', { u0: 'x' }, 'u0 (not u1 to u100)'],
    ['standard', { u101: 'x' }, 'u101 (not u1 to u100)'],
    ['standard', { U1: 'x' }, 'U1 (not u1 to u100)'],
    ['standard', { u1: { a: 1 } }, 'u1 (an object)'],
    ['standard', { u1: [{ a: 1 }] }, 'u1 (an object)'],
    ['standard', { u1: 'a#b' }, 'u1 (contains ", <, > or #)'],
    [
      'standard',
      { user_data: { phone_number: '0170' } },
      'phone_number (no leading +)',
    ],
    ['items_sold', { value: 0, quantity: 2, u100: 'x', u1: ['a', 1] }, ''],
    ['standard', { value: 'x', transaction_id: 'T-1' }, ''],
  ])('sends %s with %j as mapped and says "%s"', async (method, data, line) => {
    const { hits, lines } = await run(
      one({ settings: to('g/a+' + method), data: { value: data } }),
      order({ session: undefined }),
    );
    expect(hits).toEqual([expect.objectContaining(data)]);
    expect(lines).toEqual(
      line
        ? [expect.stringContaining(`1 Floodlight limits crossed: ${line} {`)]
        : [],
    );
  });

  it('never sends the name of the rule, a dataLayer source would take it for the shop', async () => {
    const { hits } = await run(
      one({ name: 'purchase', settings: to(PAGE) }),
      order(),
    );
    expect(hits).toEqual([expect.objectContaining({ name: 'floodlight' })]);
  });

  it.each<[string, Rule, string, string[], string[]]>([
    [
      'a list with one misspelled method',
      { settings: to(['g/a+standrad', PAGE]) },
      DC,
      [`${DC}/${PAGE}`],
      ['activity'],
    ],
    [
      'an advertiser id without DC-',
      { settings: to(PAGE) },
      '1',
      [],
      ['activity'],
    ],
    [
      'a mapped address without DC-',
      { settings: to(PAGE), data: { value: { send_to: 'o/p+standard' } } },
      DC,
      [],
      ['send_to'],
    ],
    [
      'a mapped address of another advertiser',
      { settings: to(PAGE), data: { value: { send_to: `${DC2}/o/p+unique` } } },
      DC,
      [`${DC2}/o/p+unique`],
      [],
    ],
    [
      'a mapped address the event does not have',
      { settings: to(PAGE), data: { map: { send_to: 'data.address' } } },
      DC,
      [`${DC}/${PAGE}`],
      [],
    ],
    [
      'a mapped address of Google Ads',
      { settings: to(PAGE), data: { value: { send_to: `${AW}/LABEL` } } },
      DC,
      [],
      [],
    ],
  ])('counts by the address: %s', async (_, rule, advertiserId, sent, keys) => {
    const { hits, lines } = await run(
      one(rule, { floodlight: { advertiserId } }),
      order(),
    );
    expect(hits.map(({ send_to }) => send_to)).toEqual(sent);
    expect(lines).toEqual(
      keys.map((key) =>
        expect.stringMatching(
          new RegExp(`^0 Google sends nothing.*"mappingKey":"${key}"`),
        ),
      ),
    );
  });

  it('sends nothing without an activity and says so at DEBUG', async () => {
    const { hits, lines } = await run(
      one({ settings: to(PAGE) }),
      getEvent('page view'),
    );
    expect(hits).toEqual([]);
    expect(lines).toEqual([expect.stringMatching(/^3 .*counts nothing/)]);
  });

  it('sends nothing and says nothing for a silent rule', async () => {
    const { hits, lines } = await run(
      one({ silent: true, settings: to(PAGE) }),
      order(),
    );
    expect(hits).toEqual([]);
    expect(lines).toEqual([]);
  });

  it('lays its own data over the rule, less what the rule removes', async () => {
    const { hits } = await run(
      one(
        {
          settings: to(PAGE),
          remove: ['u3'],
          data: { value: { u1: 'rule', u2: 'rule' } },
        },
        {
          floodlight: {
            ...floodlight,
            data: { value: { u2: 'own', u3: 'own' } },
          },
        },
      ),
      order(),
    );
    expect(hits).toEqual([expect.objectContaining({ u1: 'rule', u2: 'own' })]);
    expect(hits[0]).not.toHaveProperty('u3');
  });

  it.each([
    [
      'its own',
      { floodlight: { ...floodlight, ...email } },
      [{ email: 'john@example.com' }, {}, { email: 'jane@example.com' }],
    ],
    [
      'only that of Google Ads',
      { ads: { conversionId: AW, currency: 'EUR', ...email } },
      [{}, {}, {}],
    ],
  ])(
    'never sends the data of the buyer before, enhanced conversions: %s',
    async (_, settings, expected) => {
      const { hits } = await run(
        one({ settings: to(PAGE, { label: 'LABEL' }) }, settings),
        order({ email: 'john@example.com' }),
        order({ email: undefined }),
        order({ email: 'jane@example.com' }),
      );
      expect(hits.map(({ user_data }) => user_data)).toEqual(expected);
    },
  );

  it('sets up each advertiser and gives it only its own events', async () => {
    const { calls, hits } = await run(
      {
        ...one({ settings: to(SALE) }),
        second: {
          settings: { floodlight: { advertiserId: DC2, ...email } },
          mapping: { page: { view: { settings: to(PAGE) } } },
        },
      },
      order({}, { value: 1 }),
      getEvent('page view'),
    );
    expect(calls.filter(([command]) => command === 'config')).toEqual([
      ['config', DC, { groups: 'floodlight' }],
      [
        'config',
        DC2,
        { groups: 'floodlight', allow_enhanced_conversions: true },
      ],
    ]);
    expect(hits.map(({ send_to }) => send_to)).toEqual([
      `${DC}/${SALE}`,
      `${DC2}/${PAGE}`,
    ]);
  });

  it('gets no event the page sends without a target', async () => {
    const { hits, gtag } = await run(one({ settings: to(SALE) }), order());
    gtag('event', 'purchase', { value: 1 });
    expect(hits).toHaveLength(1);
  });

  it('tells Google the consent on its own: denied, config, then the update', async () => {
    const { calls, elb } = await run({
      gtag: { ...one({}).gtag, consent: { marketing: true } },
    });
    await elb('walker consent', { marketing: true });
    expect(calls.map((call) => call.slice(0, 2))).toEqual([
      ['consent', 'default'],
      ['config', DC],
      ['consent', 'update'],
    ]);
  });

  it('fails the push with vendor-not-loaded once its script failed', async () => {
    const { gtag } = one({ settings: to(PAGE) });
    const { elb } = await run({ gtag: { ...gtag, loadScript: true } });
    await elb(getEvent('page view'));
    document
      .querySelector('script[src*="DC-"]')
      ?.dispatchEvent(new Event('error'));
    const { failed } = await elb(order());
    expect(failed?.gtag?.reason?.code).toBe('vendor-not-loaded');
    document.head.innerHTML = '';
  });

  it('never gets the user data Google Ads sets in a destination of its own', async () => {
    const { hits } = await run(
      {
        ...one({ settings: to(PAGE) }),
        ads: {
          settings: { ads: { conversionId: AW, ...email } },
          mapping: {
            order: { complete: { settings: { ads: { label: 'LABEL' } } } },
          },
        },
      },
      order({ email: 'john@example.com' }),
      order({ email: undefined }),
    );
    expect(hits.map(({ user_data }) => user_data)).toEqual([{}, {}]);
  });

  it('starts gtag itself on a page without it, else Google sends nothing', async () => {
    resetConsentState();
    const dataLayer: unknown[] = [];
    const { elb } = await startFlow({
      destinations: {
        gtag: {
          code: { ...destinationGtag, env: { window: { dataLayer } } },
          config: one({ settings: to(PAGE) }).gtag,
        },
      },
    });
    await elb(order());
    expect(dataLayer.map((call) => Object(call)[0])).toEqual([
      'js',
      'config',
      'event',
    ]);
  });
});
