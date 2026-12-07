import { deriveSpanId } from '@walkeros/core';
import { mapHitToEvents } from '../map';
import { parseRequest } from '../parse';
import { defaultMapping } from '../defaults';
import type { GA4Hit, GA4Item, GA4Mapping } from '../types';

describe('mapHitToEvents — page_view', () => {
  it('maps a page_view GET hit', () => {
    const hit: GA4Hit = {
      hit: {
        v: '2',
        tid: 'G-XXX',
        cid: '111.222',
        sid: '1700000000',
        dl: 'https://shop.example/cart',
        dt: 'Cart',
      },
      events: [
        {
          en: 'page_view',
          params: { ep: {}, epn: {}, up: {}, upn: {} },
          items: [],
        },
      ],
    };
    const out = mapHitToEvents(hit, defaultMapping);
    expect(out).toHaveLength(1);
    expect(out[0]).toMatchObject({
      name: 'page view',
      entity: 'page',
      action: 'view',
    });
    // No search or hash in dl: neither key is set.
    expect(out[0].data).toEqual({
      id: '/cart',
      domain: 'shop.example',
      title: 'Cart',
    });
  });

  it('splits dl into the path as id, domain, search and hash', () => {
    const [event] = mapHitToEvents(
      parseRequest({
        url:
          'https://www.google-analytics.com/g/collect?v=2&tid=G-X&en=page_view' +
          '&dl=' +
          encodeURIComponent('https://www.example.com/docs/?foo=bar#hash'),
      }),
      defaultMapping,
    );
    expect(event.data).toEqual({
      id: '/docs/',
      domain: 'www.example.com',
      search: '?foo=bar',
      hash: '#hash',
    });
  });

  it('gives no URL parts for a dl that is no absolute URL', () => {
    const [event] = mapHitToEvents(
      {
        hit: { tid: 'G-X', dl: '/p/1?x', dt: 'P' },
        events: [
          {
            en: 'page_view',
            params: { ep: {}, epn: {}, up: {}, upn: {} },
            items: [],
          },
        ],
      },
      defaultMapping,
    );
    expect(event.data).toEqual({ title: 'P' });
    expect(event.source?.url).toBe('/p/1?x');
  });
});

describe('mapHitToEvents — hit-level merge', () => {
  it('populates user from hit-level cid, sid, uid', () => {
    const hit: GA4Hit = {
      hit: {
        tid: 'G-X',
        cid: '111.222',
        sid: '1700000000',
        uid: 'user-42',
        dl: 'https://x',
      },
      events: [
        {
          en: 'page_view',
          params: { ep: {}, epn: {}, up: {}, upn: {} },
          items: [],
        },
      ],
    };
    const out = mapHitToEvents(hit, defaultMapping);
    expect(out[0].user).toMatchObject({
      id: 'user-42',
      device: '111.222',
      session: '1700000000',
    });
  });

  it('puts the visitor facts ul and sr on user, not globals', () => {
    const hit: GA4Hit = {
      hit: { tid: 'G-X', ul: 'de-de', sr: '1920x1080', dl: 'https://x' },
      events: [
        {
          en: 'page_view',
          params: { ep: {}, epn: {}, up: {}, upn: {} },
          items: [],
        },
      ],
    };
    const out = mapHitToEvents(hit, defaultMapping);
    expect(out[0].user).toMatchObject({
      language: 'de-de',
      screenSize: '1920x1080',
    });
    expect(out[0]).not.toHaveProperty('globals');
  });

  it('populates source from hit-level p (platform) and adds type:ga4', () => {
    const hit: GA4Hit = {
      hit: { tid: 'G-X', p: 'web', dl: 'https://x' },
      events: [
        {
          en: 'page_view',
          params: { ep: {}, epn: {}, up: {}, upn: {} },
          items: [],
        },
      ],
    };
    const out = mapHitToEvents(hit, defaultMapping);
    expect(out[0].source).toMatchObject({ type: 'ga4', platform: 'web' });
  });

  it('populates consent from gcs', () => {
    const hit: GA4Hit = {
      hit: { tid: 'G-X', gcs: 'G111', dl: 'https://x' },
      events: [
        {
          en: 'page_view',
          params: { ep: {}, epn: {}, up: {}, upn: {} },
          items: [],
        },
      ],
    };
    const out = mapHitToEvents(hit, defaultMapping);
    expect(out[0].consent).toEqual({ analytics: true, marketing: true });
  });

  it('sets timestamp to the receive time (not the session start) and timing from event._et', () => {
    const hit: GA4Hit = {
      hit: { tid: 'G-X', sid: '1700000000', dl: 'https://x' },
      events: [
        {
          en: 'page_view',
          params: { ep: {}, epn: {}, up: {}, upn: {}, _et: 1234 },
          items: [],
        },
      ],
    };
    const before = Date.now();
    const out = mapHitToEvents(hit, defaultMapping);
    const after = Date.now();
    expect(out[0].timestamp).toBeGreaterThanOrEqual(before);
    expect(out[0].timestamp).toBeLessThanOrEqual(after);
    expect(out[0].timing).toBe(1234);
  });

  it('defaults timing to 0 when event._et missing', () => {
    const hit: GA4Hit = {
      hit: { tid: 'G-X', sid: '1700000000', dl: 'https://x' },
      events: [
        {
          en: 'page_view',
          params: { ep: {}, epn: {}, up: {}, upn: {} },
          items: [],
        },
      ],
    };
    const out = mapHitToEvents(hit, defaultMapping);
    expect(out[0].timing).toBe(0);
  });

  it('sets trigger to "ga4"', () => {
    const out = mapHitToEvents(
      {
        hit: { tid: 'G-X', dl: 'https://x' },
        events: [
          {
            en: 'page_view',
            params: { ep: {}, epn: {}, up: {}, upn: {} },
            items: [],
          },
        ],
      },
      defaultMapping,
    );
    expect(out[0].trigger).toBe('ga4');
  });
});

describe('mapHitToEvents — items → nested', () => {
  it('attaches items as nested product entities with mapped data keys', () => {
    const hit: GA4Hit = {
      hit: { tid: 'G-X', dl: 'https://x' },
      events: [
        {
          en: 'view_item',
          params: {
            ep: { currency: 'EUR' },
            epn: { value: 39.9 },
            up: {},
            upn: {},
          },
          items: [
            {
              id: 'SKU1',
              name: 'Red Shirt',
              brand: 'Acme',
              price: 29.95,
              quantity: 2,
              custom: {},
            },
          ],
        },
      ],
    };
    const customMapping: GA4Mapping = {
      view_item: { name: 'product view' },
    };
    const out = mapHitToEvents(hit, customMapping);
    expect(out[0].nested).toEqual([
      {
        entity: 'product',
        data: {
          id: 'SKU1',
          name: 'Red Shirt',
          brand: 'Acme',
          price: 29.95,
          quantity: 2,
        },
        nested: [],
        context: {},
      },
    ]);
  });

  it('maps the full set of GA4Item fields to camelCase keys and custom keys', () => {
    const hit: GA4Hit = {
      hit: { tid: 'G-X', dl: 'https://x' },
      events: [
        {
          en: 'view_item',
          params: { ep: {}, epn: {}, up: {}, upn: {} },
          items: [
            {
              id: 'SKU2',
              name: 'Blue Hat',
              brand: 'Acme',
              category: 'Accessories',
              category2: 'Hats',
              category3: 'Casual',
              category4: 'Summer',
              category5: 'New',
              variant: 'blue',
              price: 19.95,
              quantity: 1,
              coupon: 'SUMMER',
              discount: 5,
              listName: 'related items',
              listId: 'list_42',
              listPosition: 3,
              locationId: 'L1',
              affiliation: 'Online Store',
              creativeName: 'banner_top',
              creativeSlot: 'top',
              promotionId: 'PROMO',
              promotionName: 'Summer Sale',
              custom: { color: 'blue', size: 'M' },
            },
          ],
        },
      ],
    };
    const customMapping: GA4Mapping = {
      view_item: { name: 'product view' },
    };
    const out = mapHitToEvents(hit, customMapping);
    expect(out[0].nested).toEqual([
      {
        entity: 'product',
        data: {
          id: 'SKU2',
          name: 'Blue Hat',
          brand: 'Acme',
          category: 'Accessories',
          categories: ['Accessories', 'Hats', 'Casual', 'Summer', 'New'],
          variant: 'blue',
          price: 19.95,
          quantity: 1,
          coupon: 'SUMMER',
          discount: 5,
          list: 'related items',
          listId: 'list_42',
          position: 4,
          locationId: 'L1',
          affiliation: 'Online Store',
          creativeName: 'banner_top',
          creativeSlot: 'top',
          promotionId: 'PROMO',
          promotionName: 'Summer Sale',
          color: 'blue',
          size: 'M',
        },
        nested: [],
        context: {},
      },
    ]);
  });

  it('turns the 0-based GA4 index into a 1-based position', () => {
    const [event] = mapHitToEvents(
      {
        hit: { tid: 'G-X' },
        events: [
          {
            en: 'view_item_list',
            params: { ep: {}, epn: {}, up: {}, upn: {} },
            items: [{ id: 'SKU1', listPosition: 0, custom: {} }],
          },
        ],
      },
      defaultMapping,
    );
    expect(event.nested?.[0]?.data).toEqual({ id: 'SKU1', position: 1 });
  });

  it('collects category and category3 into categories, skipping the gap', () => {
    const [event] = mapHitToEvents(
      {
        hit: { tid: 'G-X' },
        events: [
          {
            en: 'view_item_list',
            params: { ep: {}, epn: {}, up: {}, upn: {} },
            items: [
              {
                id: 'SKU1',
                category: 'Women',
                category3: 'Sneakers',
                custom: {},
              },
            ],
          },
        ],
      },
      defaultMapping,
    );
    expect(event.nested?.[0]?.data).toEqual({
      id: 'SKU1',
      category: 'Women',
      categories: ['Women', 'Sneakers'],
    });
  });

  it('omits nested when items is empty', () => {
    const hit: GA4Hit = {
      hit: { tid: 'G-X', dl: 'https://x' },
      events: [
        {
          en: 'page_view',
          params: { ep: {}, epn: {}, up: {}, upn: {} },
          items: [],
        },
      ],
    };
    const out = mapHitToEvents(hit, defaultMapping);
    expect(out[0].nested).toBeUndefined();
  });
});

describe('mapHitToEvents — purchase (canary)', () => {
  it('purchase: T-9001 with 2 items', () => {
    const hit: GA4Hit = {
      hit: {
        v: '2',
        tid: 'G-XXX',
        cid: '111.222',
        sid: '1700000000',
        dl: 'https://shop/success',
        dt: 'Thanks',
        ul: 'de-de',
      },
      events: [
        {
          en: 'purchase',
          params: {
            ep: {
              transaction_id: 'T-9001',
              currency: 'EUR',
              coupon: 'SUMMER10',
            },
            epn: { value: 129.9, tax: 20.78, shipping: 4.99 },
            up: {},
            upn: {},
            _et: 1234,
          },
          items: [
            {
              id: 'SKU1',
              name: 'Red Shirt',
              brand: 'Acme',
              category: 'Apparel',
              variant: 'red',
              price: 29.95,
              quantity: 2,
              custom: {},
            },
            {
              id: 'SKU2',
              name: 'Blue Hat',
              brand: 'Acme',
              category: 'Accessories',
              price: 69.95,
              quantity: 1,
              custom: {},
            },
          ],
        },
      ],
    };
    const out = mapHitToEvents(hit, defaultMapping);
    expect(out).toHaveLength(1);
    expect(out[0]).toMatchObject({
      name: 'order complete',
      entity: 'order',
      action: 'complete',
      data: {
        id: 'T-9001',
        currency: 'EUR',
        value: 129.9,
        tax: 20.78,
        shipping: 4.99,
        coupon: 'SUMMER10',
      },
      nested: [
        {
          entity: 'product',
          data: {
            id: 'SKU1',
            name: 'Red Shirt',
            brand: 'Acme',
            category: 'Apparel',
            variant: 'red',
            price: 29.95,
            quantity: 2,
          },
        },
        {
          entity: 'product',
          data: {
            id: 'SKU2',
            name: 'Blue Hat',
            brand: 'Acme',
            category: 'Accessories',
            price: 69.95,
            quantity: 1,
          },
        },
      ],
      timing: 1234,
      user: { device: '111.222', session: '1700000000', language: 'de-de' },
      source: {
        type: 'ga4',
        url: 'https://shop/success',
      },
    });
  });
});

describe('mapHitToEvents — ecommerce family', () => {
  const baseHit = (
    en: string,
    params: GA4Hit['events'][0]['params'],
    items: GA4Hit['events'][0]['items'] = [],
  ): GA4Hit => ({
    hit: { tid: 'G-X', dl: 'https://x' },
    events: [{ en, params, items }],
  });

  const item: GA4Item = {
    id: 'SKU1',
    name: 'Red Shirt',
    brand: 'Acme',
    category: 'Apparel',
    variant: 'red',
    price: 19.95,
    quantity: 2,
    custom: {},
  };
  const product = {
    id: 'SKU1',
    name: 'Red Shirt',
    price: 19.95,
    quantity: 2,
    category: 'Apparel',
    brand: 'Acme',
    variant: 'red',
  };

  it.each([
    ['view_item', 'product view'],
    ['add_to_cart', 'product add'],
    ['remove_from_cart', 'product remove'],
    ['add_to_wishlist', 'wishlist add'],
  ])('%s → %s with the product keys of the first item', (en, name) => {
    const [event] = mapHitToEvents(
      baseHit(
        en,
        { ep: { currency: 'EUR' }, epn: { value: 39.9 }, up: {}, upn: {} },
        [item, { id: 'SKU2', price: 5, custom: {} }],
      ),
      defaultMapping,
    );
    expect(event.name).toBe(name);
    expect(event.data).toEqual({ ...product, currency: 'EUR', value: 39.9 });
  });

  it('view_cart → cart view', () => {
    const out = mapHitToEvents(
      baseHit('view_cart', {
        ep: { currency: 'EUR' },
        epn: { value: 199.0 },
        up: {},
        upn: {},
      }),
      defaultMapping,
    );
    expect(out[0]).toMatchObject({
      name: 'cart view',
      entity: 'cart',
      action: 'view',
      data: { currency: 'EUR', value: 199.0 },
    });
  });

  it('begin_checkout → checkout start', () => {
    const out = mapHitToEvents(
      baseHit('begin_checkout', {
        ep: { currency: 'EUR', coupon: 'SUMMER10' },
        epn: { value: 199.0 },
        up: {},
        upn: {},
      }),
      defaultMapping,
    );
    expect(out[0]).toMatchObject({
      name: 'checkout start',
      entity: 'checkout',
      action: 'start',
    });
    expect(out[0].data).toEqual({
      currency: 'EUR',
      value: 199.0,
      coupon: 'SUMMER10',
    });
  });

  it('add_shipping_info → checkout shipping with shippingMethod', () => {
    const out = mapHitToEvents(
      baseHit('add_shipping_info', {
        ep: { currency: 'EUR', shipping_tier: 'Ground' },
        epn: { value: 199.0 },
        up: {},
        upn: {},
      }),
      defaultMapping,
    );
    expect(out[0]).toMatchObject({
      name: 'checkout shipping',
      entity: 'checkout',
      action: 'shipping',
    });
    expect(out[0].data).toEqual({
      currency: 'EUR',
      value: 199.0,
      shippingMethod: 'Ground',
    });
  });

  it('add_payment_info → checkout payment with paymentMethod', () => {
    const out = mapHitToEvents(
      baseHit('add_payment_info', {
        ep: { currency: 'EUR', payment_type: 'Card' },
        epn: { value: 199.0 },
        up: {},
        upn: {},
      }),
      defaultMapping,
    );
    expect(out[0]).toMatchObject({
      name: 'checkout payment',
      entity: 'checkout',
      action: 'payment',
    });
    expect(out[0].data).toEqual({
      currency: 'EUR',
      value: 199.0,
      paymentMethod: 'Card',
    });
  });

  it('refund → order refund', () => {
    const out = mapHitToEvents(
      baseHit('refund', {
        ep: { transaction_id: 'T-9001', currency: 'EUR' },
        epn: { value: 129.9 },
        up: {},
        upn: {},
      }),
      defaultMapping,
    );
    expect(out[0]).toMatchObject({
      name: 'order refund',
      entity: 'order',
      action: 'refund',
      data: { id: 'T-9001', currency: 'EUR', value: 129.9 },
    });
  });
});

describe('mapHitToEvents - currency', () => {
  const COLLECT =
    'https://www.google-analytics.com/g/collect?v=2&tid=G-X&_p=p1&_s=1';
  const decode = (url: string, body?: string) =>
    mapHitToEvents(parseRequest({ url, body }), defaultMapping);

  // Every default rule that carries a value: gtag.js sends their currency as cu.
  it.each([
    'purchase',
    'view_item',
    'add_to_cart',
    'remove_from_cart',
    'view_cart',
    'begin_checkout',
    'add_shipping_info',
    'add_payment_info',
    'refund',
    'add_to_wishlist',
    'generate_lead',
  ])('%s reads currency from cu when ep.currency is absent', (en) => {
    const [event] = decode(`${COLLECT}&en=${en}&cu=EUR&epn.value=10`);
    expect(event.data).toMatchObject({ currency: 'EUR', value: 10 });
  });

  it('a body line cu wins over the cu in the query', () => {
    const [first, second] = decode(
      `${COLLECT}&cu=EUR`,
      'en=add_to_cart&epn.value=1\nen=add_to_cart&cu=USD&epn.value=2',
    );
    expect(first.data).toMatchObject({ currency: 'EUR' });
    expect(second.data).toMatchObject({ currency: 'USD' });
  });

  it('ep.currency wins over cu', () => {
    const [event] = decode(
      `${COLLECT}&en=purchase&cu=EUR&ep.currency=USD&epn.value=10`,
    );
    expect(event.data).toMatchObject({ currency: 'USD' });
  });

  it('a hit without cu or ep.currency carries no currency', () => {
    const [event] = decode(`${COLLECT}&en=purchase&epn.value=10`);
    expect(event.data).toEqual({ value: 10 });
  });
});

describe('mapHitToEvents — list / promotion family', () => {
  it('view_item_list → list view', () => {
    const hit: GA4Hit = {
      hit: { tid: 'G-X', dl: 'https://x' },
      events: [
        {
          en: 'view_item_list',
          params: {
            ep: { item_list_id: 'L-42', item_list_name: 'Featured' },
            epn: {},
            up: {},
            upn: {},
          },
          items: [{ id: 'SKU1', name: 'Red Shirt', price: 29.95, custom: {} }],
        },
      ],
    };
    const out = mapHitToEvents(hit, defaultMapping);
    expect(out[0]).toMatchObject({
      name: 'list view',
      entity: 'list',
      action: 'view',
      data: { id: 'L-42', name: 'Featured' },
      nested: [
        {
          entity: 'product',
          data: { id: 'SKU1', name: 'Red Shirt', price: 29.95 },
        },
      ],
    });
  });

  it('select_item → product click with the first item and the list name', () => {
    const hit: GA4Hit = {
      hit: { tid: 'G-X', dl: 'https://x' },
      events: [
        {
          en: 'select_item',
          params: {
            ep: { item_list_id: 'L-42', item_list_name: 'Featured' },
            epn: {},
            up: {},
            upn: {},
          },
          items: [{ id: 'SKU1', name: 'Red Shirt', price: 29.95, custom: {} }],
        },
      ],
    };
    const out = mapHitToEvents(hit, defaultMapping);
    expect(out[0]).toMatchObject({
      name: 'product click',
      entity: 'product',
      action: 'click',
    });
    expect(out[0].data).toEqual({
      id: 'SKU1',
      name: 'Red Shirt',
      price: 29.95,
      list: 'Featured',
    });
  });

  it('select_item reads the list from the item when the event has none', () => {
    const [event] = mapHitToEvents(
      {
        hit: { tid: 'G-X' },
        events: [
          {
            en: 'select_item',
            params: { ep: {}, epn: {}, up: {}, upn: {} },
            items: [{ id: 'SKU1', listName: 'Related', custom: {} }],
          },
        ],
      },
      defaultMapping,
    );
    expect(event.data).toEqual({ id: 'SKU1', list: 'Related' });
  });

  it('view_promotion → promotion visible (reads from firstItem)', () => {
    const hit: GA4Hit = {
      hit: { tid: 'G-X', dl: 'https://x' },
      events: [
        {
          en: 'view_promotion',
          params: { ep: {}, epn: {}, up: {}, upn: {} },
          items: [
            {
              id: 'SKU1',
              promotionId: 'P-100',
              promotionName: 'Summer Sale',
              creativeName: 'banner_top',
              creativeSlot: 'top',
              custom: {},
            },
          ],
        },
      ],
    };
    const out = mapHitToEvents(hit, defaultMapping);
    expect(out[0]).toMatchObject({
      name: 'promotion visible',
      entity: 'promotion',
      action: 'visible',
      data: {
        id: 'P-100',
        name: 'Summer Sale',
        creative: 'banner_top',
        slot: 'top',
      },
    });
  });

  it('select_promotion → promotion click (reads from firstItem)', () => {
    const hit: GA4Hit = {
      hit: { tid: 'G-X', dl: 'https://x' },
      events: [
        {
          en: 'select_promotion',
          params: { ep: {}, epn: {}, up: {}, upn: {} },
          items: [
            {
              id: 'SKU1',
              promotionId: 'P-200',
              promotionName: 'Winter Deal',
              creativeName: 'banner_side',
              creativeSlot: 'side',
              custom: {},
            },
          ],
        },
      ],
    };
    const out = mapHitToEvents(hit, defaultMapping);
    expect(out[0]).toMatchObject({
      name: 'promotion click',
      entity: 'promotion',
      action: 'click',
      data: {
        id: 'P-200',
        name: 'Winter Deal',
        creative: 'banner_side',
        slot: 'side',
      },
    });
  });

  it('select_content → content click', () => {
    const hit: GA4Hit = {
      hit: { tid: 'G-X', dl: 'https://x' },
      events: [
        {
          en: 'select_content',
          params: {
            ep: { content_type: 'article', content_id: 'A-7' },
            epn: {},
            up: {},
            upn: {},
          },
          items: [],
        },
      ],
    };
    const out = mapHitToEvents(hit, defaultMapping);
    expect(out[0]).toMatchObject({
      name: 'content click',
      entity: 'content',
      action: 'click',
      data: { type: 'article', id: 'A-7' },
    });
  });
});

describe('mapHitToEvents — engagement family', () => {
  const baseHit = (
    en: string,
    params: GA4Hit['events'][0]['params'],
  ): GA4Hit => ({
    hit: { tid: 'G-X', dl: 'https://x' },
    events: [{ en, params, items: [] }],
  });

  it('scroll → page read', () => {
    const out = mapHitToEvents(
      baseHit('scroll', {
        ep: {},
        epn: { percent_scrolled: 90 },
        up: {},
        upn: {},
      }),
      defaultMapping,
    );
    expect(out[0]).toMatchObject({
      name: 'page read',
      entity: 'page',
      action: 'read',
      data: { percent: 90 },
    });
  });

  it('click → link click', () => {
    const out = mapHitToEvents(
      baseHit('click', {
        ep: {
          link_url: 'https://example.com/x',
          link_domain: 'example.com',
          outbound: 'true',
        },
        epn: {},
        up: {},
        upn: {},
      }),
      defaultMapping,
    );
    expect(out[0]).toMatchObject({
      name: 'link click',
      entity: 'link',
      action: 'click',
      data: {
        url: 'https://example.com/x',
        domain: 'example.com',
        outbound: 'true',
      },
    });
  });

  it('file_download → file download', () => {
    const out = mapHitToEvents(
      baseHit('file_download', {
        ep: {
          file_name: 'report',
          file_extension: 'pdf',
          link_url: 'https://x/report.pdf',
        },
        epn: {},
        up: {},
        upn: {},
      }),
      defaultMapping,
    );
    expect(out[0]).toMatchObject({
      name: 'file download',
      entity: 'file',
      action: 'download',
      data: {
        name: 'report',
        extension: 'pdf',
        url: 'https://x/report.pdf',
      },
    });
  });

  it('video_start → video start', () => {
    const out = mapHitToEvents(
      baseHit('video_start', {
        ep: {
          video_title: 'Intro',
          video_url: 'https://www.youtube.com/watch?v=abc123',
          video_provider: 'youtube',
        },
        epn: {
          video_duration: 120,
          video_current_time: 0,
          video_percent: 0,
        },
        up: {},
        upn: {},
      }),
      defaultMapping,
    );
    expect(out[0]).toMatchObject({
      name: 'video start',
      entity: 'video',
      action: 'start',
      data: {
        title: 'Intro',
        url: 'https://www.youtube.com/watch?v=abc123',
        provider: 'youtube',
        duration: 120,
        position: 0,
        percent: 0,
      },
    });
    expect(out[0].data).not.toHaveProperty('current');
  });

  it('video_progress → video progress', () => {
    const out = mapHitToEvents(
      baseHit('video_progress', {
        ep: {
          video_title: 'Intro',
          video_url: 'https://www.youtube.com/watch?v=abc123',
          video_provider: 'youtube',
        },
        epn: {
          video_duration: 120,
          video_current_time: 60,
          video_percent: 50,
        },
        up: {},
        upn: {},
      }),
      defaultMapping,
    );
    expect(out[0]).toMatchObject({
      name: 'video progress',
      entity: 'video',
      action: 'progress',
      data: {
        title: 'Intro',
        url: 'https://www.youtube.com/watch?v=abc123',
        provider: 'youtube',
        duration: 120,
        position: 60,
        percent: 50,
      },
    });
  });

  it('video_complete → video complete', () => {
    const out = mapHitToEvents(
      baseHit('video_complete', {
        ep: {
          video_title: 'Intro',
          video_url: 'https://www.youtube.com/watch?v=abc123',
          video_provider: 'youtube',
        },
        epn: {
          video_duration: 120,
          video_current_time: 120,
          video_percent: 100,
        },
        up: {},
        upn: {},
      }),
      defaultMapping,
    );
    expect(out[0]).toMatchObject({
      name: 'video complete',
      entity: 'video',
      action: 'complete',
      data: {
        title: 'Intro',
        url: 'https://www.youtube.com/watch?v=abc123',
        provider: 'youtube',
        duration: 120,
        position: 120,
        percent: 100,
      },
    });
  });

  it('form_start → form start', () => {
    const out = mapHitToEvents(
      baseHit('form_start', {
        ep: {
          form_id: 'F1',
          form_name: 'Contact',
          form_destination: 'https://x/submit',
        },
        epn: {},
        up: {},
        upn: {},
      }),
      defaultMapping,
    );
    expect(out[0]).toMatchObject({
      name: 'form start',
      entity: 'form',
      action: 'start',
      data: {
        id: 'F1',
        name: 'Contact',
        destination: 'https://x/submit',
      },
    });
  });

  it('form_submit → form submit', () => {
    const out = mapHitToEvents(
      baseHit('form_submit', {
        ep: {
          form_id: 'F1',
          form_name: 'Contact',
          form_destination: 'https://x/submit',
        },
        epn: {},
        up: {},
        upn: {},
      }),
      defaultMapping,
    );
    expect(out[0]).toMatchObject({
      name: 'form submit',
      entity: 'form',
      action: 'submit',
      data: {
        id: 'F1',
        name: 'Contact',
        destination: 'https://x/submit',
      },
    });
  });

  it('search → search submit', () => {
    const out = mapHitToEvents(
      baseHit('search', {
        ep: { search_term: 'sneakers' },
        epn: {},
        up: {},
        upn: {},
      }),
      defaultMapping,
    );
    expect(out[0]).toMatchObject({
      name: 'search submit',
      entity: 'search',
      action: 'submit',
      data: { term: 'sneakers' },
    });
  });

  it('login → user login', () => {
    const out = mapHitToEvents(
      baseHit('login', {
        ep: { method: 'google' },
        epn: {},
        up: {},
        upn: {},
      }),
      defaultMapping,
    );
    expect(out[0]).toMatchObject({
      name: 'user login',
      entity: 'user',
      action: 'login',
      data: { method: 'google' },
    });
  });

  it('sign_up → user signup', () => {
    const out = mapHitToEvents(
      baseHit('sign_up', {
        ep: { method: 'email' },
        epn: {},
        up: {},
        upn: {},
      }),
      defaultMapping,
    );
    expect(out[0]).toMatchObject({
      name: 'user signup',
      entity: 'user',
      action: 'signup',
      data: { method: 'email' },
    });
  });

  it('generate_lead → lead submit with source', () => {
    const out = mapHitToEvents(
      baseHit('generate_lead', {
        ep: { currency: 'EUR', lead_source: 'Trade show' },
        epn: { value: 50 },
        up: {},
        upn: {},
      }),
      defaultMapping,
    );
    expect(out[0]).toMatchObject({
      name: 'lead submit',
      entity: 'lead',
      action: 'submit',
    });
    expect(out[0].data).toEqual({
      currency: 'EUR',
      value: 50,
      source: 'Trade show',
    });
  });

  it('share → content share', () => {
    const out = mapHitToEvents(
      baseHit('share', {
        ep: { method: 'twitter', content_type: 'article', item_id: 'A-9' },
        epn: {},
        up: {},
        upn: {},
      }),
      defaultMapping,
    );
    expect(out[0]).toMatchObject({
      name: 'content share',
      entity: 'content',
      action: 'share',
      data: { method: 'twitter', type: 'article', id: 'A-9' },
    });
  });
});

describe('mapHitToEvents — auto-fired noise events', () => {
  it('drops user_engagement by default', () => {
    const hit: GA4Hit = {
      hit: { tid: 'G-X' },
      events: [
        {
          en: 'user_engagement',
          params: {
            ep: {},
            epn: { engagement_time_msec: 1500 },
            up: {},
            upn: {},
          },
          items: [],
        },
      ],
    };
    expect(mapHitToEvents(hit, defaultMapping)).toEqual([]);
  });

  it('drops session_start by default', () => {
    const hit: GA4Hit = {
      hit: { tid: 'G-X' },
      events: [
        {
          en: 'session_start',
          params: { ep: {}, epn: {}, up: {}, upn: {} },
          items: [],
        },
      ],
    };
    expect(mapHitToEvents(hit, defaultMapping)).toEqual([]);
  });

  it('drops first_visit by default', () => {
    const hit: GA4Hit = {
      hit: { tid: 'G-X' },
      events: [
        {
          en: 'first_visit',
          params: { ep: {}, epn: {}, up: {}, upn: {} },
          items: [],
        },
      ],
    };
    expect(mapHitToEvents(hit, defaultMapping)).toEqual([]);
  });

  it('user can opt in by overriding ignore', () => {
    const userMapping: GA4Mapping = {
      ...defaultMapping,
      user_engagement: {
        name: 'session engagement',
        data: { map: { time: 'params.epn.engagement_time_msec' } },
      },
    };
    const hit: GA4Hit = {
      hit: { tid: 'G-X' },
      events: [
        {
          en: 'user_engagement',
          params: {
            ep: {},
            epn: { engagement_time_msec: 1500 },
            up: {},
            upn: {},
          },
          items: [],
        },
      ],
    };
    const out = mapHitToEvents(hit, userMapping);
    expect(out[0]).toMatchObject({
      name: 'session engagement',
      data: { time: 1500 },
    });
  });
});

describe('mapHitToEvents — * fallback', () => {
  it('falls back to ga4 track for unknown events', () => {
    const hit: GA4Hit = {
      hit: { tid: 'G-X' },
      events: [
        {
          en: 'custom_something',
          params: { ep: { foo: 'bar' }, epn: {}, up: {}, upn: {} },
          items: [],
        },
      ],
    };
    const out = mapHitToEvents(hit, defaultMapping);
    expect(out[0]).toMatchObject({
      name: 'ga4 track',
      entity: 'ga4',
      action: 'track',
      data: { event_name: 'custom_something' },
    });
  });
});

describe('mapHitToEvents - event id', () => {
  const COLLECT = 'https://region1.google-analytics.com/g/collect';
  const SPAN_ID = /^[0-9a-f]{16}$/;

  function decode(url: string, body?: string) {
    return mapHitToEvents(parseRequest({ url, body }), defaultMapping);
  }

  const pageHit = (s: string, tid = 'G-ABC') =>
    `${COLLECT}?v=2&tid=${tid}&_p=1718112345&cid=111.222&sid=1700000000&_s=${s}`;

  it('derives a span-shaped id (16 lowercase hex chars)', () => {
    const [event] = decode(`${pageHit('1')}&en=page_view&dl=https%3A%2F%2Fx`);
    expect(event.id).toMatch(SPAN_ID);
  });

  it('derives the id with the shared deriveSpanId (hit key, position)', () => {
    const out = decode(
      pageHit('3'),
      'en=add_to_cart&epn.value=1\nen=add_to_cart&epn.value=2',
    );
    const key = JSON.stringify(['ga4', 'G-ABC', '111.222', '1718112345', '3']);
    expect(out.map((event) => event.id)).toEqual([
      deriveSpanId(key, 0),
      deriveSpanId(key, 1),
    ]);
  });

  it('gives two events in one batched hit distinct ids', () => {
    const out = decode(
      pageHit('3'),
      'en=add_to_cart&epn.value=1\nen=add_to_cart&epn.value=2',
    );
    expect(out).toHaveLength(2);
    expect(out[0].id).not.toBe(out[1].id);
  });

  it('yields the same ids when the same hit is decoded twice', () => {
    const body = 'en=add_to_cart&epn.value=1\nen=begin_checkout&epn.value=2';
    const first = decode(pageHit('3'), body).map((e) => e.id);
    const second = decode(pageHit('3'), body).map((e) => e.id);
    expect(second).toEqual(first);
  });

  it('gives two hits on one page with different _s distinct ids', () => {
    const [a] = decode(`${pageHit('1')}&en=page_view&dl=https%3A%2F%2Fx`);
    const [b] = decode(`${pageHit('2')}&en=scroll&epn.percent_scrolled=90`);
    expect(a.id).not.toBe(b.id);
  });

  it('gives the same page and sequence on two properties distinct ids', () => {
    const [a] = decode(`${pageHit('1', 'G-ONE')}&en=page_view`);
    const [b] = decode(`${pageHit('1', 'G-TWO')}&en=page_view`);
    expect(a.id).not.toBe(b.id);
  });

  it.each([
    ['_p', `${COLLECT}?v=2&tid=G-ABC&cid=111.222&_s=1&en=page_view`],
    ['_s', `${COLLECT}?v=2&tid=G-ABC&cid=111.222&_p=1718112345&en=page_view`],
  ])('falls back to a random span id when %s is missing', (_key, url) => {
    const [a] = decode(url);
    const [b] = decode(url);
    expect(a.id).toMatch(SPAN_ID);
    expect(b.id).toMatch(SPAN_ID);
    expect(a.id).not.toBe(b.id);
  });
});

describe('mapHitToEvents - source', () => {
  it('marks the GA4 decoder and keeps the raw page load id and hit sequence', () => {
    const out = mapHitToEvents(
      parseRequest({
        url: 'https://region1.google-analytics.com/g/collect?v=2&tid=G-ABC&_p=1718112345&_s=4&en=page_view',
      }),
      defaultMapping,
    );
    expect(out[0].source).toEqual({
      type: 'ga4',
      pageLoadId: '1718112345',
      hitSequence: '4',
    });
  });
});

describe('mapHitToEvents - page context', () => {
  const baseHit: GA4Hit = {
    hit: { v: '2', tid: 'G-XXX', cid: '111.222', sid: '1700000000' },
    events: [
      {
        en: 'page_view',
        params: { ep: {}, epn: {}, up: {}, upn: {} },
        items: [],
      },
    ],
  };

  it('sets source.url and source.referrer from dl and dr', () => {
    const [event] = mapHitToEvents(
      {
        ...baseHit,
        hit: {
          ...baseHit.hit,
          dl: 'https://shop.example/p/1',
          dr: 'https://google.com/',
        },
      },
      defaultMapping,
    );
    expect(event.source).toMatchObject({
      type: 'ga4',
      url: 'https://shop.example/p/1',
      referrer: 'https://google.com/',
    });
  });

  it('omits url and referrer when the hit has none', () => {
    const [event] = mapHitToEvents(baseHit, defaultMapping);
    expect(event.source).not.toHaveProperty('url');
    expect(event.source).not.toHaveProperty('referrer');
  });

  it('keeps a relative dl as-is', () => {
    const [event] = mapHitToEvents(
      { ...baseHit, hit: { ...baseHit.hit, dl: '/p/1?x' } },
      defaultMapping,
    );
    expect(event.source?.url).toBe('/p/1?x');
  });
});
