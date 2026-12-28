import { Level } from '@walkeros/core';
import type { Transformer } from '@walkeros/core';
import type { Types } from '../types';
import { SECRET, signed, startShop } from './flow';

function money(amount: string, currency_code = 'USD') {
  return { presentment_money: { amount, currency_code } };
}

function order(overrides: Record<string, unknown> = {}): string {
  return JSON.stringify({
    id: 1,
    subtotal_price: '10.00',
    subtotal_price_set: money('10.00'),
    line_items: [],
    ...overrides,
  });
}

function refund(overrides: Record<string, unknown> = {}): string {
  return JSON.stringify({
    id: 2,
    order_id: 1,
    refund_line_items: [],
    transactions: [
      { kind: 'refund', status: 'success', amount: '5.00', currency: 'USD' },
    ],
    ...overrides,
  });
}

describe('settings', () => {
  const invalid: Array<[string, Transformer.Config<Types>]> = [
    ['no secret', {}],
    ['an empty secret', { settings: { secret: '' } }],
    ['an empty list', { settings: { secret: [] } }],
    ['an empty secret in a list', { settings: { secret: ['a', ''] } }],
  ];

  it.each(invalid)('%s stops the start', async (_case, config) => {
    await expect(startShop(config)).rejects.toMatchObject({
      name: 'StepError',
      code: 'config',
      message: 'Config settings secret missing',
    });
  });

  it('takes orders signed with either secret while it is rotated', async () => {
    const { send, delivered } = await startShop({
      settings: { secret: ['new', 'old'] },
    });
    await send(signed('orders/create', order({ id: 1 }), 'old'));
    await send(signed('orders/create', order({ id: 2 }), 'new'));
    expect(delivered.map(({ data }) => data.id)).toEqual(['1', '2']);
  });
});

describe('request', () => {
  it.each([
    [
      'headers',
      { map: { rawBody: { key: 'rawBody' } } },
      /ingest\.headers missing, map it in the source's config\.ingest(?!.*JSON)/,
    ],
    [
      'rawBody',
      { map: { headers: { key: 'headers' } } },
      /ingest\.rawBody missing, map it in the source's config\.ingest.*JSON, not XML/,
    ],
  ])(
    'answers 500 and names %s when config.ingest lacks it',
    async (_key, ingest, text) => {
      const { send, answers, logs } = await startShop(undefined, ingest);
      const result = await send(signed('orders/create', order()));

      expect(result.reason?.code).toBe('missing-input');
      expect(answers).toMatchObject([{ status: 500 }]);
      const errors = logs.filter(({ level }) => level === Level.ERROR);
      expect(errors).toHaveLength(1);
      expect(errors[0].text).toMatch(text);
    },
  );

  it('answers 401 without a signature', async () => {
    const { send, answers } = await startShop();
    const { headers, rawBody } = signed('orders/create', order());
    delete headers['x-shopify-hmac-sha256'];
    await send({ headers, rawBody });
    expect(answers).toMatchObject([{ status: 401 }]);
  });

  it('checks the signature before it parses', async () => {
    const { send, answers, logs } = await startShop();
    await send(signed('orders/create', '<xml/>', 'other'));
    expect(answers).toMatchObject([{ status: 401 }]);
    expect(logs.map(({ text }) => text).join()).not.toContain('JSON');
  });

  // The signature does not cover Content-Type, so the parsed body, and the
  // event the source makes of it, can contradict the signed text.
  const contradiction = {
    id: 'evil',
    name: 'evil name',
    data: { id: 'evil', extra: 'evil' },
    user: { id: 'evil' },
    custom: { test: 'evil' },
    timestamp: 1,
  };
  const cart = '{"id":"cart-1"}';

  it.each([
    ['an order', 'orders/create', order(), 'webhook-1'],
    ['a topic without a rule', 'carts/update', cart, 'webhook-1'],
    ['no webhook id', 'carts/update', cart, undefined],
    ['an empty webhook id', 'carts/update', cart, ''],
  ])(
    'reads only the signed text, not the parsed body or the event: %s',
    async (_case, topic, rawBody, webhookId) => {
      const { send, decoded } = await startShop();
      const { headers } = signed(topic, rawBody);
      if (webhookId === undefined) delete headers['x-shopify-webhook-id'];
      else headers['x-shopify-webhook-id'] = webhookId;

      await send({ headers, rawBody });
      await send({ headers, rawBody, body: contradiction }, contradiction);

      expect(decoded).toHaveLength(2);
      expect(decoded[1]).toEqual(decoded[0]);
      expect(JSON.stringify(decoded)).not.toContain('evil');
    },
  );

  it.each([
    ['a failed order', 'orders/create', '{"id":1}'],
    ['an ignored topic', 'carts/update', cart],
  ])(
    'makes no event of the incoming one: %s',
    async (_case, topic, rawBody) => {
      const { send, decoded, delivered } = await startShop({
        settings: {
          secret: SECRET,
          mapping: { 'carts/update': { ignore: true } },
        },
      });
      await send(
        { ...signed(topic, rawBody), body: contradiction },
        contradiction,
      );
      expect(decoded).toEqual([]);
      expect(delivered).toEqual([]);
    },
  );

  it('reports a lost order after a forged request', async () => {
    const { send, logs } = await startShop();
    await send(signed('orders/create', order(), 'other'));
    await send(signed('orders/create', '{"id":1}'));

    const errors = logs.filter(({ level }) => level === Level.ERROR);
    expect(errors).toHaveLength(2);
    expect(errors[1].text).toContain('orders/create');
  });

  it('leaves no secret, signature or body in a log line or an answer', async () => {
    const { send, answers, logs } = await startShop();
    const forged = signed('orders/create', order({ note: 'private' }), 'other');
    await send(forged);
    await send(signed('orders/create', '{"note":"private"}'));
    await send(signed('orders/create', '{"note":"private"'));

    const left = JSON.stringify([answers, logs]);
    expect(left).not.toContain('private');
    expect(left).not.toContain(SECRET);
    expect(left).not.toContain(forged.headers['x-shopify-hmac-sha256']);
  });
});

describe('event id', () => {
  it('is the order id both Shopify packages derive', async () => {
    const { send, delivered } = await startShop();
    await send(signed('orders/create', order({ id: 5772377096262 })));
    expect(delivered[0].id).toBe('90d32665982b2c79');
  });

  it('stays the same when Shopify sends an order again', async () => {
    const { send, delivered } = await startShop();
    const delivery = signed('orders/create', order());
    await send(delivery);
    await send({
      ...delivery,
      headers: { ...delivery.headers, 'x-shopify-webhook-id': 'webhook-2' },
    });
    expect(delivered).toHaveLength(2);
    expect(delivered[1].id).toBe(delivered[0].id);
    expect(delivered[1].name).toBe('order complete');
  });

  it.each([
    ['missing', undefined],
    ['empty', ''],
  ])('follows the body when the webhook id is %s', async (_case, webhookId) => {
    const { send, delivered } = await startShop();
    for (const rawBody of ['{"id":1}', '{"id":2}', '{"id":1}']) {
      const { headers } = signed('orders/paid', rawBody);
      if (webhookId === undefined) delete headers['x-shopify-webhook-id'];
      else headers['x-shopify-webhook-id'] = webhookId;
      await send({ headers, rawBody });
    }
    const [first, second, again] = delivered.map(({ id }) => id);
    expect(second).not.toBe(first);
    expect(again).toBe(first);
  });

  it('is the same for a number and a global id', async () => {
    const { send, delivered } = await startShop();
    await send(
      signed(
        'orders/create',
        order({
          id: 'gid://shopify/Order/450789469',
          customer: { id: 'gid://shopify/Customer/207119551' },
          line_items: [{ product_id: 'gid://shopify/Product/632910392' }],
        }),
      ),
    );
    expect(delivered[0]).toMatchObject({
      id: '84d88088278d1e06',
      data: { id: '450789469' },
      user: { id: '207119551' },
      nested: [{ data: { id: '632910392' } }],
    });
  });

  it('differs for two refunds of one order', async () => {
    const { send, delivered } = await startShop();
    await send(signed('refunds/create', refund({ id: 2 })));
    await send(signed('refunds/create', refund({ id: 3 })));
    expect(delivered.map(({ data }) => data.id)).toEqual(['1', '1']);
    expect(delivered[1].id).not.toBe(delivered[0].id);
  });

  it('does not follow the name a rule gives the event', async () => {
    const { send, delivered } = await startShop({
      settings: {
        secret: SECRET,
        mapping: { 'orders/create': { extend: { name: 'order sold' } } },
      },
    });
    await send(signed('orders/create', order({ id: 5772377096262 })));
    expect(delivered[0]).toMatchObject({
      id: '90d32665982b2c79',
      name: 'order sold',
    });
  });
});

describe('money', () => {
  it.each([
    ['orders/create', 'id', order({ id: undefined })],
    [
      // Cut by include_fields: the shop's USD must not meet the buyer's EUR.
      'orders/create',
      'subtotal_price_set',
      order({
        subtotal_price_set: undefined,
        currency: 'USD',
        line_items: [{ id: 7, price_set: money('9.00', 'EUR'), quantity: 1 }],
      }),
    ],
    [
      'orders/create',
      'subtotal_price_set',
      order({ subtotal_price_set: money('') }),
    ],
    ['refunds/create', 'id', refund({ id: null })],
    ['refunds/create', 'transactions', refund({ transactions: undefined })],
    [
      'refunds/create',
      'transactions',
      refund({ transactions: [{ kind: 'refund', status: 'success' }] }),
    ],
    [
      'refunds/create',
      'currency',
      refund({
        transactions: [{ kind: 'refund', status: 'success', amount: '5.00' }],
      }),
    ],
  ])('%s without %s fails', async (topic, key, rawBody) => {
    const { send, delivered, logs } = await startShop();
    const result = await send(signed(topic, rawBody));
    expect(delivered).toEqual([]);
    expect(result.reason?.code).toBe('invalid');
    const [error] = logs.filter(({ level }) => level === Level.ERROR);
    expect(error.text).toContain(`${topic} without ${key}`);
  });

  it('adds up without float noise', async () => {
    const { send, delivered } = await startShop();
    const amounts = ['0.10', '0.20'];
    await send(
      signed(
        'refunds/create',
        refund({
          transactions: amounts.map((amount) => ({
            kind: 'refund',
            status: 'success',
            amount,
            currency: 'EUR',
          })),
        }),
      ),
    );
    expect(delivered[0].data).toMatchObject({ value: 0.3, currency: 'EUR' });
  });

  // include_fields can keep line_items.price and cut line_items.price_set.
  function cutLists(currency: string | undefined, paidIn: string): string {
    return order({
      currency,
      subtotal_price_set: money('100.00', paidIn),
      discount_applications: [
        { target_selection: 'all' },
        { target_selection: 'entitled' },
      ],
      line_items: [
        {
          id: 7,
          price: '110.00',
          quantity: 1,
          discount_allocations: [
            { amount: '11.00', discount_application_index: 0 },
          ],
        },
        {
          id: 8,
          price_set: money('50.00', paidIn),
          quantity: 1,
          discount_allocations: [
            { amount: '5.50', discount_application_index: 1 },
          ],
        },
      ],
      shipping_lines: [{ price: '5.50', discounted_price: '5.50' }],
    });
  }

  it.each([
    ["the shop's is USD", 'USD'],
    ["the order does not name the shop's", undefined],
  ])(
    'never reads a shop amount in an order paid in EUR when %s',
    async (_case, currency) => {
      const { send, delivered } = await startShop();
      await send(signed('orders/create', cutLists(currency, 'EUR')));

      expect(delivered[0].data).toStrictEqual({
        id: '1',
        value: 100,
        currency: 'EUR',
      });
      expect(delivered[0].nested.map(({ data }) => data)).toStrictEqual([
        { id: '7', quantity: 1 },
        { id: '8', quantity: 1 },
      ]);
    },
  );

  it("reads a shop amount in an order paid in the shop's currency", async () => {
    const { send, delivered } = await startShop();
    await send(signed('orders/create', cutLists('USD', 'USD')));

    expect(delivered[0].data).toStrictEqual({
      id: '1',
      value: 100,
      shipping: 5.5,
      discount: 11,
      currency: 'USD',
    });
    expect(delivered[0].nested.map(({ data }) => data)).toStrictEqual([
      { id: '7', price: 110, quantity: 1 },
      { id: '8', price: 44.5, quantity: 1 },
    ]);
  });

  it('reads a plain amount beside a currency of its own in such an order', async () => {
    const { send, delivered } = await startShop({
      settings: {
        secret: SECRET,
        mapping: {
          'orders/updated': {
            data: {
              map: {
                value: 'refunds.0.transactions.0.money.amount',
                currency: 'refunds.0.transactions.0.money.currency',
              },
            },
          },
        },
      },
    });
    const transaction = { amount: '5.00', currency: 'EUR' };
    await send(
      signed(
        'orders/updated',
        order({ refunds: [{ transactions: [transaction] }] }),
      ),
    );
    expect(delivered[0].data).toEqual({ value: 5, currency: 'EUR' });
  });

  it('leaves the price out when a discount on it has no readable amount', async () => {
    const { send, delivered } = await startShop();
    const line = {
      id: 7,
      price_set: money('50.00'),
      quantity: 2,
      discount_allocations: [{ discount_application_index: 0 }],
    };
    await send(signed('orders/create', order({ line_items: [line] })));
    expect(delivered[0].nested[0].data).toEqual({ id: '7', quantity: 2 });
  });

  it('keeps the currency of an order that lists transactions', async () => {
    const { send, delivered } = await startShop();
    await send(signed('orders/create', order({ transactions: [] })));
    expect(delivered[0].data).toMatchObject({ value: 10, currency: 'USD' });
  });

  it("falls back to the line's own id", async () => {
    const { send, delivered } = await startShop();
    const line = {
      id: 7,
      product_id: null,
      variant_id: null,
      sku: '',
      title: 'Gift wrap',
      price_set: money('2.00'),
      quantity: 1,
    };
    await send(signed('orders/create', order({ line_items: [line] })));
    expect(delivered[0].nested[0].data).toEqual({
      id: '7',
      name: 'Gift wrap',
      price: 2,
      quantity: 1,
    });
  });
});

describe('mapping', () => {
  it.each([
    ['nothing', 'nowhere', '90d32665982b2c79'],
    ['a number', 'order_number', '90d32665982b2c79'],
    ['a text', 'confirmation_number', 'WALKEROS1'],
  ])(
    'never takes the incoming id when a rule on id finds %s',
    async (_case, path, id) => {
      const { send, delivered } = await startShop({
        settings: {
          secret: SECRET,
          mapping: { 'orders/create': { extend: { policy: { id: path } } } },
        },
      });
      const rawBody = order({
        id: 5772377096262,
        order_number: 1001,
        confirmation_number: 'WALKEROS1',
      });
      await send(signed('orders/create', rawBody), {
        id: 'evil',
        name: 'evil name',
      });
      expect(delivered[0].id).toBe(id);
    },
  );

  it.each([
    ['removes', 'without', {}, { id: '5' }],
    [
      'keeps',
      'with',
      { marketing: true },
      { id: '5', email: 'jane@example.com' },
    ],
  ])(
    '%s a field a policy gates by consent, %s that consent',
    async (_verb, _case, consent, user) => {
      const { send, delivered } = await startShop(
        {
          settings: {
            secret: SECRET,
            mapping: {
              'orders/create': {
                extend: {
                  policy: {
                    user: 'customer',
                    'user.email': {
                      key: 'customer.email',
                      consent: { marketing: true },
                    },
                  },
                },
              },
            },
          },
        },
        undefined,
        consent,
      );
      const customer = { id: 5, email: 'jane@example.com' };
      await send(signed('orders/create', order({ customer })));
      expect(delivered[0].user).toStrictEqual(user);
    },
  );

  it('takes the fallback for a topic named like an object member', async () => {
    const { send, delivered } = await startShop();
    await send(signed('constructor', '{"id":1}'));
    expect(delivered[0]).toMatchObject({
      name: 'shopify constructor',
      data: { id: '1' },
    });
  });

  it('gives a topic without a default the fallback rule to extend', async () => {
    const { send, delivered } = await startShop({
      settings: {
        secret: SECRET,
        mapping: {
          'orders/paid': {
            extend: { data: { map: { total: 'money.total_price' } } },
          },
        },
      },
    });
    await send(
      signed('orders/paid', order({ total_price_set: money('12.50') })),
    );
    expect(delivered[0]).toMatchObject({
      name: 'shopify orders/paid',
      data: { id: '1', total: 12.5 },
    });
  });

  it('removes a key a rule names in remove', async () => {
    const { send, delivered } = await startShop({
      settings: {
        secret: SECRET,
        mapping: { 'orders/create': { remove: ['currency'] } },
      },
    });
    await send(signed('orders/create', order()));
    expect(delivered[0].data).toEqual({ id: '1', value: 10 });
  });

  it("reads an amount without a buyer's currency in the object's own", async () => {
    const { send, delivered } = await startShop({
      settings: {
        secret: SECRET,
        mapping: {
          'checkouts/create': {
            name: 'checkout start',
            data: {
              map: {
                value: 'money.subtotal_price',
                currency: 'money.currency',
              },
            },
          },
        },
      },
    });
    await send(
      signed(
        'checkouts/create',
        JSON.stringify({ subtotal_price: '398.00', currency: 'USD' }),
      ),
    );
    expect(delivered[0].data).toEqual({ value: 398, currency: 'USD' });
  });
});
