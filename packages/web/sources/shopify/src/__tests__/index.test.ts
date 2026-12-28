import { Level, isObject } from '@walkeros/core';
import { examples } from '../dev';
import { closeShops, consent, openShop, settle } from './flow';

const { step } = examples;
const names = (events: Array<{ name: string }>) =>
  events.map(({ name }) => name);

beforeEach(() => {
  jest.useRealTimers();
});
afterEach(closeShops);

describe('queue', () => {
  // A checkout takes longer to map than a page view and must stay ahead of it.
  it('delivers queued entries, then live ones, each once and in order', async () => {
    const { live, warehouse, ads } = await openShop({
      queue: [step.checkoutStarted.in, step.pageViewed.in],
    });
    await live(step.cartViewed.in, step.searchSubmitted.in);

    const expected = [
      'checkout start',
      'page view',
      'cart view',
      'search submit',
    ];
    expect(names(warehouse)).toEqual(expected);
    expect(names(ads)).toEqual(expected);
  });

  it('waits for run, also with live entries', async () => {
    const { collector, live, ads } = await openShop({
      run: false,
      queue: [step.pageViewed.in],
    });
    await live(step.productViewed.in);
    expect(ads).toEqual([]);
    expect(collector.consent).toEqual({});

    await collector.command('run');
    await settle();
    expect(names(ads)).toEqual(['page view', 'product view']);
  });

  it('does not wait for a delivery before it hands over the next event', async () => {
    const { live, ads } = await openShop({
      slow: true,
      init: consent(false),
      queue: [step.pageViewed.in],
    });
    await live(consent(true), step.productAdded.in, step.cartViewed.in);
    expect(names(ads)).toEqual(['page view', 'product add', 'cart view']);
  });

  it('leaves entries to the next flow after a shutdown', async () => {
    const first = await openShop({ queue: [step.pageViewed.in] });
    await first.collector.command('shutdown');
    await first.live(step.productViewed.in);

    const second = await openShop({ pixel: first.pixel });
    expect(names(first.warehouse)).toEqual(['page view']);
    expect(names(second.warehouse)).toEqual(['product view']);
  });

  it('reports a page without the snippet in one ERROR line', async () => {
    Reflect.deleteProperty(window, 'shopifyPixel');
    const { logs, collector } = await openShop({ pixel: { events: [] } });
    const errors = logs.filter(({ level }) => level === Level.ERROR);

    expect(errors).toHaveLength(1);
    expect(errors[0].message).toContain('window.shopifyPixel');
    expect(errors[0].message).toContain('snippet');
    expect(errors[0].message).toContain(
      'https://www.walkeros.io/docs/sources/web/shopify',
    );
    expect(collector.status.failed).toBe(0);
  });

  it('goes on after entries that are no event, with a debug line each', async () => {
    const { live, warehouse, logs } = await openShop();
    const before = logs.length;
    await live(null, 'text', {}, { name: 7 }, { name: '' });
    const lines = logs.slice(before);
    expect(lines).toHaveLength(5);
    expect(lines.every(({ level }) => level === Level.DEBUG)).toBe(true);

    await live(step.pageViewed.in);
    expect(names(warehouse)).toEqual(['page view']);
  });

  it('goes on after an entry it cannot read, with an ERROR line', async () => {
    const cyclic: Record<string, unknown> = { name: 'my_store:loop' };
    cyclic.customData = cyclic;
    const { live, warehouse, logs } = await openShop();
    await live(cyclic, step.pageViewed.in);

    expect(names(warehouse)).toEqual(['page view']);
    expect(logs.filter(({ level }) => level === Level.ERROR)).toHaveLength(1);
  });

  it('goes on when the log handler throws', async () => {
    const { live, warehouse, ads } = await openShop({
      init: {},
      brokenLog: true,
    });
    await live({}, consent(true), step.pageViewed.in);
    expect(names(warehouse)).toEqual(['page view']);
    expect(names(ads)).toEqual(['page view']);
  });
});

describe('consent', () => {
  // The first flow may still work off a full queue when the next one starts.
  it.each([
    ['read by the first flow', [], true],
    [
      'still waiting in the first flow',
      Array<unknown>(50).fill(step.checkoutStarted.in),
      false,
    ],
  ])('starts the next flow with a denial %s', async (_case, ahead, wait) => {
    const first = await openShop();
    first.pixel.events.push(...ahead, consent(false));
    if (wait) await settle();
    await first.collector.command('shutdown');

    const second = await openShop({ pixel: first.pixel });
    await second.live(step.productViewed.in);
    expect(names(second.warehouse)).toEqual(['product view']);
    expect(second.ads).toEqual([]);
  });

  // Review focus: the visitor accepts after the page view was queued.
  it('delivers a page view queued before a later grant, once', async () => {
    const { live, ads } = await openShop({
      init: consent(false),
      queue: [step.pageViewed.in],
    });
    expect(ads).toEqual([]);

    await live(consent(true));
    expect(names(ads)).toEqual(['page view']);

    await live(consent(true), step.productViewed.in);
    expect(names(ads)).toEqual(['page view', 'product view']);
  });

  it('delivers a page view queued before a grant in the same queue, once', async () => {
    const { ads } = await openShop({
      init: consent(false),
      queue: [step.pageViewed.in, consent(true), step.productViewed.in],
    });
    expect(names(ads)).toEqual(['page view', 'product view']);
  });

  it.each([
    ['at page load', consent(false), []],
    ['in the queue', consent(true), [consent(false)]],
  ])(
    'never delivers to a gated destination after a denial %s',
    async (_case, init, queue) => {
      const { live, ads, warehouse } = await openShop({
        init,
        queue: [...queue, step.pageViewed.in],
      });
      await live(step.checkoutStarted.in, step.checkoutCompleted.in);

      expect(ads).toEqual([]);
      expect(names(warehouse)).toEqual([
        'page view',
        'checkout start',
        'order complete',
      ]);
    },
  );

  it.each([
    [true, false],
    [false, true],
  ])(
    'denies marketing with marketingAllowed %s and saleOfDataAllowed %s',
    async (marketingAllowed, saleOfDataAllowed) => {
      const { live, collector, ads } = await openShop({
        init: { customerPrivacy: { marketingAllowed, saleOfDataAllowed } },
      });
      await live(step.checkoutCompleted.in);
      expect(collector.consent).toMatchObject({ marketing: false });
      expect(ads).toEqual([]);
    },
  );

  it('stops a gated destination on a withdrawal', async () => {
    const { live, ads } = await openShop();
    await live(step.pageViewed.in);
    await live(consent(false), step.productViewed.in);
    expect(names(ads)).toEqual(['page view']);
  });

  it('denies what Shopify does not allow with true', async () => {
    const { collector, live } = await openShop();
    await live({ customerPrivacy: { marketingAllowed: true } });
    expect(collector.consent).toEqual({
      analytics: false,
      marketing: false,
      functional: false,
    });

    await live(consent(true), { customerPrivacy: null });
    expect(collector.consent).toMatchObject({ marketing: false });
  });

  it('reports the state at page load only once', async () => {
    const { collector, live } = await openShop({ init: consent(false) });
    await live(consent(true));
    await collector.command('run');
    await settle();
    expect(collector.consent).toMatchObject({ marketing: true });
  });

  it('merges categoryMap over the defaults', async () => {
    const { collector } = await openShop({
      init: step.saleOfDataDenied.in,
      settings: { categoryMap: { saleOfDataAllowed: 'sale' } },
    });
    expect(collector.consent).toEqual({
      analytics: true,
      marketing: true,
      functional: true,
      sale: false,
    });
  });
});

describe('order id', () => {
  function order(id: unknown) {
    const { in: entry } = step.checkoutCompleted;
    if (!isObject(entry) || !isObject(entry.data))
      throw new Error('checkoutCompleted holds an entry');
    const { checkout } = entry.data;
    if (!isObject(checkout))
      throw new Error('checkoutCompleted has a checkout');
    return { ...entry, data: { checkout: { ...checkout, order: { id } } } };
  }

  it.each(['5772377096262', 'gid://shopify/OrderIdentity/5772377096262'])(
    'gives %s the event id both Shopify packages derive',
    async (id) => {
      const { live, warehouse } = await openShop({
        settings: {
          mapping: { checkout_completed: { extend: { name: 'order paid' } } },
        },
      });
      await live(order(id));
      expect(warehouse).toMatchObject([
        {
          id: '90d32665982b2c79',
          name: 'order paid',
          data: { id: '5772377096262' },
        },
      ]);
    },
  );

  it('derives none without an order id, so two orders stay two', async () => {
    const { live, warehouse } = await openShop();
    await live(order(null), order(null));
    expect(new Set(warehouse.map(({ id }) => id)).size).toBe(2);
  });

  it.each([
    ['data.checkout.token', 'c1001'],
    ['data.checkout.missing', '90d32665982b2c79'],
  ])(
    'is what a rule on id finds at %s, else the derived one',
    async (path, id) => {
      const { live, warehouse } = await openShop({
        settings: {
          mapping: { checkout_completed: { extend: { policy: { id: path } } } },
        },
      });
      await live(step.checkoutCompleted.in);
      expect(warehouse).toMatchObject([{ id }]);
    },
  );
});

describe('event', () => {
  it('leaves out what the entry does not hold', async () => {
    const { live, warehouse } = await openShop();
    await live({ name: 'checkout_started' });
    expect(warehouse).toMatchObject([
      {
        name: 'checkout start',
        trigger: 'checkout_started',
        data: {},
        nested: [],
        user: {},
        timestamp: expect.any(Number),
      },
    ]);
    expect(warehouse[0].source).not.toHaveProperty('url');
    expect(warehouse[0].source).not.toHaveProperty('referrer');
  });

  it("treats an own event with an object's built-in name like any other", async () => {
    const { live, warehouse } = await openShop();
    await live({ name: 'constructor', customData: { a: 1 } });
    expect(warehouse).toMatchObject([
      { name: 'shopify constructor', data: { customData: { a: 1 } } },
    ]);
  });

  it.each([
    'https://shop.example.com/123/orders/a1b2/authenticate?key=example-key',
    'https://shop.example.com/en-us/checkouts/cn/c1/thank-you?key=example-key#key=example-key',
    'https://shop.example.com/orders?key=example-key',
    'https://shop.example.com/checkouts?key=example-key',
    'https://shop.example.com/Checkouts/c1?key=example-key',
    'https://shop.example.com/account/login?checkout_url=https://shop.example.com/checkouts/c1?key=example-key',
    'https://shop.example.com/account/login?checkout_url=https%3A%2F%2Fshop.example.com%2Fcheckouts%2Fc1%3Fkey%3Dexample-key',
  ])('leaves the access key of %s behind', async (href) => {
    const { search, hash, pathname } = new URL(href);
    const location = { href, search, hash, pathname };
    const { live, warehouse } = await openShop({
      settings: {
        mapping: {
          page_viewed: {
            extend: {
              data: {
                map: {
                  search: 'context.document.location.search',
                  hash: 'context.window.location.hash',
                  href: 'context.window.location.href',
                },
              },
            },
          },
        },
      },
    });
    await live({
      name: 'page_viewed',
      context: { document: { location, referrer: href }, window: { location } },
    });

    const url = href.split('?')[0];
    expect(warehouse).toMatchObject([
      { data: { id: pathname, href: url }, source: { url, referrer: url } },
    ]);
    expect(JSON.stringify(warehouse)).not.toContain('key');
  });
});

describe('currency', () => {
  it.each(['checkout_started', 'checkout_completed'])(
    'of %s is the one of its value',
    async (name) => {
      const { live, warehouse } = await openShop();
      const subtotalPrice = { amount: 10, currencyCode: 'EUR' };
      await live(
        { name, data: { checkout: { subtotalPrice, currencyCode: null } } },
        { name, data: { checkout: { subtotalPrice, currencyCode: 'USD' } } },
      );
      const data = { value: 10, currency: 'EUR' };
      expect(warehouse).toMatchObject([{ data }, { data }]);
    },
  );
});

describe('cart line', () => {
  const eur = (value: number) => ({ amount: value, currencyCode: 'EUR' });
  // Three shirts at 20 with 10 % off.
  const shirts = {
    merchandise: { id: '1', price: eur(20) },
    quantity: 3,
    cost: { totalAmount: eur(54) },
  };
  const cap = {
    merchandise: { id: '2', price: eur(15) },
    quantity: 1,
    cost: { totalAmount: eur(15) },
  };

  it('adds up to the value of the cart', async () => {
    const { live, warehouse } = await openShop();
    const cost = { totalAmount: eur(69) };
    await live({
      name: 'cart_viewed',
      data: { cart: { cost, lines: [shirts, cap] } },
    });
    expect(warehouse).toMatchObject([
      {
        data: { value: 69 },
        nested: [
          { data: { price: 18, quantity: 3 } },
          { data: { price: 15, quantity: 1 } },
        ],
      },
    ]);
  });

  it.each(['product_added_to_cart', 'product_removed_from_cart'])(
    'has the price after its discount in %s, and none without a cost',
    async (name) => {
      const { live, warehouse } = await openShop();
      await live(
        { name, data: { cartLine: shirts } },
        { name, data: { cartLine: { ...shirts, cost: null } } },
      );
      expect(warehouse.map(({ data }) => data)).toEqual([
        { id: '1', price: 18, currency: 'EUR', quantity: 3 },
        { id: '1', currency: 'EUR', quantity: 3 },
      ]);
    },
  );
});

describe('shipping', () => {
  function shipped(delivery: unknown, shippingLine: unknown = null) {
    return {
      name: 'checkout_completed',
      data: { checkout: { delivery, shippingLine } },
    };
  }
  const amount = (value: number) => ({ amount: value, currencyCode: 'USD' });

  it.each([
    [
      'is 0 with free shipping by code',
      shipped(
        {
          selectedDeliveryOptions: [
            { cost: amount(5), costAfterDiscounts: amount(0) },
          ],
        },
        { price: amount(5) },
      ),
      0,
    ],
    [
      'is the sum of the delivery options after discounts',
      shipped(
        {
          selectedDeliveryOptions: [
            { cost: amount(5), costAfterDiscounts: amount(2.1) },
            { cost: amount(4), costAfterDiscounts: amount(4.2) },
          ],
        },
        { price: amount(9) },
      ),
      6.3,
    ],
    [
      'is the shipping line when an option has no cost after discounts',
      shipped(
        {
          selectedDeliveryOptions: [
            { cost: amount(5), costAfterDiscounts: amount(5) },
            { cost: amount(4), costAfterDiscounts: null },
          ],
        },
        { price: amount(9) },
      ),
      9,
    ],
    [
      'is the shipping line without delivery options',
      shipped({ selectedDeliveryOptions: [] }, { price: amount(9) }),
      9,
    ],
    ['is left out when nothing was shipped', shipped(null), undefined],
  ])('%s', async (_case, entry, expected) => {
    const { live, warehouse } = await openShop();
    await live(entry);
    expect(warehouse.map(({ data }) => data.shipping)).toStrictEqual([
      expected,
    ]);
  });
});

describe('mapping', () => {
  it('extends the fallback for an event without a rule', async () => {
    const { live, warehouse } = await openShop({
      settings: {
        mapping: {
          checkout_contact_info_submitted: {
            extend: { policy: { 'user.email': 'data.checkout.email' } },
          },
        },
      },
    });
    await live(step.contactInfo.in);
    expect(warehouse).toMatchObject([
      {
        name: 'shopify checkout_contact_info_submitted',
        data: { id: 'c1001' },
        user: { email: 'jane@example.com' },
      },
    ]);
  });

  it('leaves the device out while the consent of its rule is missing', async () => {
    const rule = { key: 'clientId', consent: { marketing: true } };
    const { live, warehouse } = await openShop({
      init: consent(false),
      settings: {
        mapping: {
          page_viewed: { extend: { policy: { 'user.device': rule } } },
        },
      },
    });
    await live(step.pageViewed.in, consent(true), step.pageViewed.in);
    expect(warehouse.map(({ user }) => user.device)).toEqual([
      undefined,
      expect.any(String),
    ]);
  });

  it('removes a key a rule names in remove', async () => {
    const { live, warehouse } = await openShop({
      settings: { mapping: { page_viewed: { remove: ['title'] } } },
    });
    await live(step.pageViewed.in);
    expect(warehouse.map(({ data }) => data)).toEqual([
      { id: '/products/mug' },
    ]);
  });

  it('drops an event its rule ignores, with a debug line', async () => {
    const { live, warehouse, logs } = await openShop({
      settings: { mapping: { cart_viewed: { ignore: true } } },
    });
    await live(step.cartViewed.in);
    expect(warehouse).toEqual([]);
    expect(
      logs.filter(
        ({ level, message }) =>
          level === Level.DEBUG && message.includes('cart_viewed'),
      ),
    ).toHaveLength(1);
  });
});
