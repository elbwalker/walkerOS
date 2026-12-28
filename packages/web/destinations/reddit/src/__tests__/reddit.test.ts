import type { Mapping } from '@walkeros/core';
import type { Settings } from '../types';
import { startFlow } from '@walkeros/collector';
import { destinationReddit } from '..';
import { A, B, event, reason, reddit, snippet, start } from './pixel';

const consent = { marketing: true };
const names = (calls: unknown[][]) => calls.map(([command]) => command);

beforeEach(() => {
  jest.useRealTimers();
});

describe('the script', () => {
  const script = () => document.querySelector('script');
  const quickStart = (lines: string[] = [], timeout?: number) =>
    startFlow({
      logger: { handler: (_, message) => void lines.push(message) },
      destinations: {
        step0: {
          code: destinationReddit,
          config: { loadScript: true, timeout, settings: { pixelId: A } },
        },
      },
    });

  afterEach(() => {
    script()?.remove();
    delete window.rdt;
  });

  it('sends what was called before it arrived, in its order, without an env', async () => {
    const { elb } = await quickStart();
    await elb(event('page view', 'a'));
    expect(script()?.src).toBe(
      `https://www.redditstatic.com/ads/pixel.js?pixel_id=${A}`,
    );

    const pixel = reddit();
    pixel.load(window, A);
    script()?.dispatchEvent(new Event('load'));
    await elb(event('page view', 'b'));

    expect(pixel.sent).toMatchObject([
      { pixel: A, event: 'PageVisit', data: { conversionId: 'a' } },
      { pixel: A, event: 'PageVisit', data: { conversionId: 'b' } },
    ]);
  });

  it('says at once that it did not load, also when no event follows', async () => {
    const lines: string[] = [];
    const { elb } = await quickStart(lines);
    await elb(event('page view', 'a'));

    script()?.dispatchEvent(new Event('error'));
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(lines).toEqual([expect.stringContaining(`know pixel ${A}`)]);

    expect(reason(await elb(event('page view', 'b')))).toMatchObject({
      code: 'vendor-not-loaded',
    });
    expect(lines).toHaveLength(1);
  });

  it('says that it has not answered by the deadline', async () => {
    const lines: string[] = [];
    const { elb } = await quickStart(lines, 20);
    await elb(event('page view', 'a'));
    await new Promise((resolve) => setTimeout(resolve, 40));
    expect(lines).toEqual([expect.stringContaining('has not answered')]);
  });

  it('collects and sends nothing by itself, and keeps what the account shares about the page', async () => {
    const { elb, pixel, load } = await start();
    await elb(event('page view', 'a'));
    load();
    expect(pixel.page).toMatchObject({
      matching: false,
      setupTool: false,
      esc: { page_metadata: true },
    });
  });

  it('collects nothing by itself when Reddit leaves the settings out', async () => {
    const { elb, pixel, window } = await start();
    await elb(event('page view', 'a'));
    pixel.load(window);
    expect(pixel.page).toMatchObject({ matching: false, setupTool: false });
  });
});

describe('the page brings the pixel', () => {
  it("fails without one and leaves the page's own snippet free to run", async () => {
    const { elb, window, document, pixel, load } = await start({
      loadScript: false,
    });
    expect(reason(await elb(event('page view', 'a')))).toMatchObject({
      code: 'vendor-not-ready',
    });
    expect(window.rdt).toBeUndefined();

    snippet(window);
    load();
    await elb(event('page view', 'b'));

    expect(names(pixel.calls)).toEqual(['init', 'track']);
    expect(document.querySelectorAll('script')).toHaveLength(0);
  });

  it('names a tag that already runs the same pixel', async () => {
    const window = {};
    snippet(window);
    const { elb, lines, pixel, load } = await start({}, { window });
    await elb(event('page view', 'a'));
    load();

    expect(pixel.sent).toHaveLength(1);
    expect(lines).toEqual([
      { level: 'ERROR', message: expect.stringContaining(A), code: 'config' },
    ]);
  });

  it.each([false, true])(
    'does not take the page from another pixel (its script runs: %s)',
    async (runs) => {
      const window = {};
      snippet(window, B);
      const { elb, document, lines, pixel } = await start({}, { window });
      if (runs) pixel.load(window, B);

      const failure = reason(await elb(event('page view', 'a')));

      expect(failure?.code).toBe('config');
      expect(failure?.message).toContain(B);
      expect(failure?.message).toContain(A);
      expect(names(pixel.calls)).toEqual(runs ? ['init'] : []);
      expect(document.querySelectorAll('script')).toHaveLength(0);
      expect(lines).toHaveLength(1);
    },
  );

  it('fails when another pixel takes the page later', async () => {
    const { elb, window, pixel, load } = await start();
    await elb(event('page view', 'a'));
    load();
    snippet(window, B);

    expect(reason(await elb(event('page view', 'b')))?.code).toBe('config');
    expect(pixel.sent).toHaveLength(1);
  });
});

it('gives each of two pixels its own events, also while they start together', async () => {
  const { elb, lines, pixel, load } = await start({}, { steps: [A, B] });
  await Promise.all([
    elb(event('page view', 'a')),
    elb(event('page view', 'b')),
  ]);
  load();
  await Promise.all([
    elb(event('page view', 'c')),
    elb(event('page view', 'd')),
  ]);

  const of = (id: string) =>
    pixel.sent
      .filter((sent) => sent.pixel === id)
      .map(({ data }) => data.conversionId)
      .sort();
  expect(of(A)).toEqual(['a', 'b', 'c', 'd']);
  expect(of(B)).toEqual(['a', 'b', 'c', 'd']);
  expect(lines).toEqual([]);
});

describe('consent', () => {
  it('takes the cookies away with a no and gives them back with a new yes', async () => {
    const { elb, pixel, load } = await start({ consent });
    await elb('walker consent', consent);
    await elb(event('page view', 'a'));
    load();
    expect(pixel.page.cookies).toBe(true);

    await elb('walker consent', { marketing: false });
    await elb(event('page view', 'b'));
    expect(pixel.page.cookies).toBe(false);
    expect(pixel.sent).toHaveLength(1);

    await elb('walker consent', consent);
    expect(names(pixel.calls)).toEqual([
      'init',
      'track',
      'disableFirstPartyCookies',
      'enableFirstPartyCookies',
      'track',
    ]);
  });

  it('tells a no once, and nothing about another key', async () => {
    const { elb, pixel, load } = await start({ consent });
    await elb('walker consent', consent);
    await elb(event('page view', 'a'));
    load();
    await elb('walker consent', { statistics: false });
    expect(names(pixel.calls)).toEqual(['init', 'track']);

    await elb('walker consent', { marketing: false });
    await elb('walker consent', { marketing: false });
    expect(names(pixel.calls).slice(2)).toEqual(['disableFirstPartyCookies']);
  });

  it('leaves no cookie when the no comes before the script', async () => {
    const { elb, pixel, load } = await start({ consent });
    await elb('walker consent', consent);
    await elb(event('page view', 'a'));
    await elb('walker consent', { marketing: false });
    load();
    expect(names(pixel.calls)).toEqual([
      'init',
      'track',
      'disableFirstPartyCookies',
    ]);
  });

  it('repeats a no the pixel did not take', async () => {
    const { elb, lines, pixel, window, load } = await start({ consent });
    await elb('walker consent', consent);
    await elb(event('page view', 'a'));
    load();
    const { rdt } = window;
    const send = rdt?.sendEvent;
    if (rdt)
      rdt.sendEvent = () => {
        throw new Error('x');
      };
    await elb('walker consent', { marketing: false });
    expect(lines).toMatchObject([{ code: 'consent-not-applied' }]);
    if (rdt) rdt.sendEvent = send;
    await elb('walker consent', { marketing: false });
    expect(pixel.page.cookies).toBe(false);
  });

  it('keeps the cookies while one of two keys stands', async () => {
    const both = { marketing: true, ads: true };
    const { elb, pixel, load } = await start({ consent: both });
    await elb('walker consent', both);
    await elb(event('page view', 'a'));
    load();
    await elb('walker consent', { ads: false });
    expect(pixel.page.cookies).toBe(true);
    await elb('walker consent', { marketing: false });
    expect(pixel.page.cookies).toBe(false);
  });

  it('says nothing to Reddit without a consent key', async () => {
    const { elb, pixel, load } = await start();
    await elb(event('page view', 'a'));
    load();
    await elb('walker consent', { marketing: false });
    expect(names(pixel.calls)).toEqual(['init', 'track']);
  });
});

/** One order through one rule, on a page where the script runs. */
async function order(
  data: Mapping.Value,
  props: Parameters<typeof event>[2] = {},
  settings: Partial<Settings> = {},
  name = 'Purchase',
) {
  const flow = await start({
    settings: { pixelId: A, ...settings },
    mapping: { order: { complete: { name, data } } },
  });
  const result = await flow.elb(event('order complete', 'e1', props));
  flow.load();
  const [first] = flow.pixel.sent;
  return { ...flow, result, sent: first };
}
const metadata = (map: Mapping.Map): Mapping.Value => ({
  map: { event_metadata: { map } },
});
const user = (map: Mapping.Map): Mapping.Value => ({
  map: { user: { map } },
});

describe('the event', () => {
  it('sends an amount as it is, for currencies with none, two and three decimals', async () => {
    const { elb, pixel, load } = await start({
      mapping: {
        order: {
          complete: {
            name: 'Purchase',
            data: metadata({
              conversion_id: 'data.id',
              value_decimal: 'data.value',
              currency: 'data.currency',
            }),
          },
        },
      },
    });
    for (const [value, currency] of [
      [4500, 'JPY'],
      [25.42, 'EUR'],
      [12.345, 'KWD'],
    ])
      await elb(
        event('order complete', 'e', { data: { id: 17, value, currency } }),
      );
    load();
    expect(pixel.sent.map(({ data }) => data)).toEqual([
      { conversionId: 17, value: 4500, currency: 'JPY' },
      { conversionId: 17, value: 25.42, currency: 'EUR' },
      { conversionId: 17, value: 12.345, currency: 'KWD' },
    ]);
  });

  it.each([undefined, null, ''])(
    'keeps the event id when the order id is %p, and sends no empty value',
    async (empty) => {
      const { sent, lines } = await order(
        metadata({
          conversion_id: 'data.id',
          item_count: { fn: () => empty },
          products: 'data.id',
        }),
        { data: { id: empty } },
      );
      expect(sent.data).toEqual({ conversionId: 'e1' });
      expect(lines).toEqual([]);
    },
  );

  it.each<[string, Mapping.Map]>([
    [
      'value_decimal',
      { value_decimal: { value: '25,42' }, currency: { value: 'EUR' } },
    ],
    ['currency', { value_decimal: { value: 5 }, currency: { value: 'eur' } }],
    ['item_count', { item_count: { set: [{ value: 'S1' }] } }],
    ['item_count', { item_count: { fn: () => Infinity } }],
    ['conversion_id', { conversion_id: { value: true } }],
    [
      'products.quantity',
      { products: { map: { quantity: { value: 'two' } } } },
    ],
    [
      'products.item_price',
      { products: { map: { item_price: { value: '9,99' } } } },
    ],
    ['products.name', { products: { map: { name: { value: 5 } } } }],
  ])('sends an odd %s as mapped, with one WARN', async (key, map) => {
    const { sent, lines } = await order(metadata(map));
    expect(Object.keys(sent.data)).toHaveLength(
      key === 'conversion_id' ? 1 : 1 + Object.keys(map).length,
    );
    expect(lines).toEqual([
      {
        level: 'WARN',
        message: expect.stringContaining(key),
        code: 'mapping',
      },
    ]);
    expect(lines[0].message).not.toMatch(/25,42|eur|S1|two|9,99/);
  });

  it('sends odd and falsy values as mapped', async () => {
    const { sent } = await order(
      metadata({
        value_decimal: { value: '25,42' },
        currency: { value: 'eur' },
        item_count: { value: 0 },
      }),
    );
    expect(sent.data).toEqual({
      conversionId: 'e1',
      value: '25,42',
      currency: 'eur',
      itemCount: 0,
    });
  });

  it('names an amount without a currency', async () => {
    const { lines } = await order(metadata({ value_decimal: { value: 5 } }));
    expect(lines).toEqual([
      expect.objectContaining({
        level: 'WARN',
        message: expect.stringContaining('none beside value_decimal'),
      }),
    ]);
  });

  it.each([NaN, null, ''])(
    'names the amount an order has lost: %p beside its currency',
    async (amount) => {
      const { sent, lines } = await order(
        metadata({
          value_decimal: { fn: () => amount },
          currency: { value: 'EUR' },
        }),
      );
      expect(sent.data).toEqual({ conversionId: 'e1', currency: 'EUR' });
      expect(lines).toEqual([
        {
          level: 'ERROR',
          message:
            'Reddit does not get event_metadata.value_decimal (no amount beside the currency)',
          code: 'not-sent',
        },
      ]);
    },
  );

  it.each<[string, Mapping.Value]>([
    ['event_metadata.value', metadata({ value: { value: 5 } })],
    [
      'event_metadata.conversionId',
      metadata({ conversionId: { value: 'T1' } }),
    ],
    ['event_metadata (not an object)', { map: { event_metadata: 'name' } }],
    ['user (not an object)', { map: { user: 'name' } }],
    ['products.item_id', metadata({ products: 'data.items' })],
    ['one of the products (not an object)', metadata({ products: 'data.ids' })],
    ['user.ip_address', user({ ip_address: { value: '1.2.3.4' } })],
    ['user.email (not one text value)', user({ email: 'data.ids' })],
    [
      'user.email (not an address',
      user({ email: { value: 'JÖRG@b.example' } }),
    ],
    ['user.phone_number (no country', user({ phone_number: { value: '+12' } })],
    [
      'user.phone_number (no country',
      user({ phone_number: { value: '040 12' } }),
    ],
  ])('names what it leaves out: %s', async (text, data) => {
    const { sent, lines } = await order(data, {
      data: { ids: ['S1'], items: [{ item_id: 'S1', id: 'S1' }] },
    });
    expect(sent.data).toMatchObject({ conversionId: 'e1' });
    expect(lines).toEqual([
      {
        level: 'ERROR',
        message: expect.stringContaining(text),
        code: /not an address|no country/.test(text)
          ? 'field-warning'
          : 'not-sent',
      },
    ]);
    expect(lines[0].message).not.toMatch(/JÖRG|1\.2\.3|\+12|040|S1/);
  });

  it.each([
    ['value_decimal', ' (map it under event_metadata)'],
    ['products', ' (map it under event_metadata)'],
    ['email', ' (map it under user)'],
    // No place takes them: the pixel finds the click, and has no `value`
    ['click_id', ''],
    ['value', ''],
  ])('says where %s belongs when it has a place', async (key, place) => {
    const { lines } = await order({ map: { [key]: { value: '5' } } });
    expect(lines).toEqual([
      {
        level: 'ERROR',
        message: `Reddit does not get ${key}${place}`,
        code: 'not-sent',
      },
    ]);
  });

  it('does not let one loss hide another', async () => {
    const { lines } = await order(
      metadata({ value: { value: 5 }, currency: { value: 'eur' } }),
      {},
      {},
      'purchase',
    );
    expect(lines.map(({ code }) => code)).toEqual([
      'unconfirmed',
      'not-sent',
      'mapping',
    ]);
  });
});

describe('the name', () => {
  it.each([
    ['Lead', 'Lead', undefined, 0],
    ['demo request', 'Custom', 'demo request', 0],
    ['Custom', 'Custom', 'Custom', 0],
    ['add_to_cart', 'Custom', 'add_to_cart', 1],
    ['Signup', 'Custom', 'Signup', 1],
    ['x'.repeat(65), 'Custom', 'x'.repeat(65), 1],
  ])('%s is sent as %s', async (name, type, customEventName, said) => {
    const { sent, lines } = await order({ map: {} }, {}, {}, name);
    expect(sent).toMatchObject({ event: type });
    expect(sent.data.customEventName).toBe(customEventName);
    expect(lines).toHaveLength(said);
  });

  it('needs no rule for a page view', async () => {
    const { elb, pixel, load } = await start({
      data: { map: { user: { map: { external_id: 'user.id' } } } },
    });
    await elb(event('page view', 'a', { user: { id: 'us3r' } }));
    await elb(event('product view', 'b'));
    load();
    expect(pixel.sent).toMatchObject([
      { event: 'PageVisit', data: { externalId: 'us3r' } },
      { event: 'Custom', data: { customEventName: 'product view' } },
    ]);
  });
});

describe('the visitor', () => {
  const known = { email: ' John@Shop.example ', phone: '0049 (0)40 12345678' };
  const john = user({ email: 'data.email', phone_number: 'data.phone' });

  it('is sent in the form the hash of the server has, and stays in the event', async () => {
    const { sent, elb, pixel } = await order(john, { data: known });
    expect(sent.data).toMatchObject({
      email: 'John@Shop.example',
      phoneNumber: '+494012345678',
    });
    await elb(event('order complete', 'e2', { data: known }));
    expect(pixel.sent[1].data).toMatchObject({ email: 'John@Shop.example' });
  });

  // 001 and 0011 are exit codes too: what follows is no US number
  it.each([
    ['001 (555) 444-1234', '+15554441234'],
    ['0011 49 40 12345678', undefined],
    ['001 155 555 2671', undefined],
  ])('%s has the phone number %s', async (phone, phoneNumber) => {
    const { sent, lines } = await order(john, { data: { phone } });
    expect(sent.data.phoneNumber).toBe(phoneNumber);
    expect(lines.map(({ code }) => code)).toEqual(
      phoneNumber ? [] : ['field-warning'],
    );
  });

  it.each([
    ['user_data', 'user.email'],
    ['user', 'user_data'],
  ])(
    'mapped under %s stays when the rule removes %s, as on the server',
    async (name, path) => {
      const { elb, pixel, load } = await start({
        data: { map: { [name]: { map: { email: 'user.email' } } } },
        mapping: { page: { view: { remove: [path] } } },
      });
      await elb(event('page view', 'a', { user: { email: 'a@b.example' } }));
      load();
      expect(pixel.sent[0].data).toEqual({ conversionId: 'a' });
    },
  );

  it.each(['opt_out', 'data_processing_options'])(
    'who has a %s is not sent without it',
    async (key) => {
      const { result, pixel } = await order(user({ [key]: 'data.flag' }), {
        data: { flag: true },
      });
      expect(reason(result)).toMatchObject({ code: 'mapping' });
      expect(pixel.sent).toEqual([]);

      const without = await order(user({ [key]: 'data.flag' }), {
        data: { flag: false },
      });
      expect(without.pixel.sent).toHaveLength(1);
      expect(without.lines).toEqual([]);
    },
  );
});

it('needs a pixel id', async () => {
  const { elb } = await start({ settings: {} });
  expect(reason(await elb(event('page view', 'a')))).toMatchObject({
    code: 'config',
  });
});
