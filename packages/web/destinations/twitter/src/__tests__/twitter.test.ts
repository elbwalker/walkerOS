import type { WalkerOS } from '@walkeros/core';
import type { Rule, Settings } from '../types';
import { startFlow } from '@walkeros/collector';
import { Level } from '@walkeros/core';
import { destinationTwitter } from '..';
import { examples } from '../dev';
import {
  event,
  ORDER,
  parameters,
  reason,
  snippet,
  start,
  started,
  x,
} from './pixel';

const consent = { marketing: true };
const LEAD = 'tw-o8z6j-o8z22';
const order: Rule = { settings: { eventId: { value: ORDER } } };
const lead: Rule = { settings: { eventId: { value: LEAD } } };
/** One rule for `form submit`, its mapped data under `data`. */
const form = (rule: Rule) => ({
  mapping: {
    form: { submit: { data: { map: { user_data: 'data.user' } }, ...rule } },
  },
});
const all = (settings: Rule['settings'] = lead.settings): Rule => ({
  settings,
  data: 'data',
});

beforeEach(() => {
  jest.useRealTimers();
});

describe('the pixel on the page', () => {
  const script = () => document.querySelector('script');
  const quickStart = () =>
    startFlow({
      logger: { handler: () => {} },
      destinations: {
        o8z6j: {
          code: destinationTwitter,
          config: {
            loadScript: true,
            settings: { ...examples.minimal.settings },
            mapping: { order: { complete: order } },
          },
        },
      },
    });

  afterEach(() => {
    script()?.remove();
    delete window.twq;
    delete window.twttr;
  });

  it('sends what was called before the script arrived, in its order, without an env', async () => {
    const { elb } = await quickStart();
    await elb(event('order complete', 'b', { data: { value: 5 } }));
    expect(script()?.src).toBe('https://static.ads-twitter.com/uwt.js');

    const pixel = x();
    pixel.load(window);
    script()?.dispatchEvent(new Event('load'));
    await elb(event('order complete', 'c'));

    expect(pixel.pageViews()).toEqual(['o8z6j']);
    expect(pixel.events()).toMatchObject([
      { id: ORDER, data: { conversion_id: 'b' } },
      { id: ORDER, data: { conversion_id: 'c' } },
    ]);
  });

  it('fails the push after the script was blocked', async () => {
    const { elb } = await quickStart();
    await elb(event('order complete', 'a'));

    script()?.dispatchEvent(new Event('error'));

    expect(reason(await elb(event('order complete', 'b')))).toMatchObject({
      code: 'vendor-not-loaded',
    });
  });

  it("fails without loadScript and leaves the page's own snippet free to run", async () => {
    const { elb, window, document, pixel, load } = await start({
      loadScript: false,
    });
    expect(reason(await elb(event('order complete', 'a')))).toMatchObject({
      code: 'vendor-not-ready',
    });
    expect(window.twq).toBeUndefined();

    // The snippet has run meanwhile, and brings the script itself
    snippet(window);
    load();
    await elb(event('order complete', 'b'));
    expect(pixel.events()).toHaveLength(1);
    expect(document.querySelectorAll('script')).toHaveLength(0);
  });

  it("fails when an older X tag ran first, because X's script never reads our calls", async () => {
    const { elb, window, lines, pixel } = await start({ consent });
    pixel.load(window);

    await elb('walker consent', consent);
    const result = await elb(event('order complete', 'a'));

    expect(reason(result)).toMatchObject({
      code: 'vendor-not-ready',
      message: expect.stringContaining('oct.js'),
    });
    expect(lines).toEqual([
      expect.objectContaining({ level: 'ERROR', code: 'vendor-not-ready' }),
    ]);
  });

  it('says that the pixel does not start without its id', async () => {
    const { elb } = await start({ settings: undefined });
    expect(reason(await elb(event('order complete', 'a')))).toMatchObject({
      code: 'config',
    });
  });

  it("turns off what X's script sends by itself, for its own pixel only", async () => {
    const { elb, window, pixel, load } = await start({}, ['one', 'two']);
    await elb(event('page view', 'a'));
    load();
    window.twq?.exe?.('config', 'of the page');

    pixel.purchase();

    expect(pixel.sent.filter(({ what }) => what === 'automatic')).toEqual([
      { what: 'automatic', id: 'of the page' },
    ]);
  });
});

describe('page views', () => {
  it('counts the page once and each other address, without a rule', async () => {
    const { elb, go, pixel } = await started();
    await elb(event('page view', 'b'));
    expect(pixel.pageViews()).toHaveLength(1);

    go('/next');
    await elb(event('page view', 'c'));
    go('/');
    await elb(event('page view', 'd'));
    expect(pixel.pageViews()).toHaveLength(3);
    expect(pixel.events()).toHaveLength(0);
  });

  it('counts them once for two steps of one pixel', async () => {
    const { elb, go, pixel, load } = await start(
      { settings: { pixelId: 'o8z6j' } },
      ['pages', 'orders'],
    );
    await elb(event('page view', 'a'));
    load();
    go('/next');
    await elb(event('page view', 'b'));
    expect(pixel.pageViews()).toEqual(['o8z6j', 'o8z6j']);
  });

  it('counts them for each pixel', async () => {
    const { elb, go, pixel, load } = await start({}, ['one', 'two']);
    await elb(event('page view', 'a'));
    load();
    go('/next');
    await elb(event('page view', 'b'));
    expect(pixel.pageViews()).toEqual(['one', 'two', 'one', 'two']);
  });

  it('sends the conversion of a rule beside the page view, on the same address again too', async () => {
    const { elb, pixel } = await started({ mapping: { page: { view: lead } } });
    await elb(event('page view', 'b'));
    expect(pixel.pageViews()).toHaveLength(1);
    expect(pixel.events()).toMatchObject([
      { id: LEAD, data: { conversion_id: 'first' } },
      { id: LEAD, data: { conversion_id: 'b' } },
    ]);
  });

  it('counts the first page once when its address changed before the yes', async () => {
    const { elb, go, pixel, load } = await start({ consent });
    await elb(event('page view', 'a'));
    go('/#faq');
    await elb('walker consent', consent);
    load();
    expect(pixel.pageViews()).toHaveLength(1);
  });

  it.each<[string, Rule, string | undefined]>([
    ['settings', { settings: { value: 'data.value' } }, 'missing-input'],
    ['data', { data: { map: { user_data: 'user' } } }, 'missing-input'],
    ['nothing for X', { consent: {} }, undefined],
  ])(
    'counts the page for a rule without Event ID that maps %s',
    async (_, view, code) => {
      const { elb, pixel, load } = await start({ mapping: { page: { view } } });
      const result = await elb(event('page view', 'a'));
      load();
      expect(reason(result)?.code).toBe(code);
      expect(pixel.pageViews()).toHaveLength(1);
      expect(pixel.events()).toHaveLength(0);
    },
  );
});

describe('consent', () => {
  it('leaves the page alone before a yes, then sends what was held once', async () => {
    const { elb, window, pixel, load } = await start({ consent });
    await elb(event('page view', 'a'));
    await elb(event('order complete', 'held'));
    expect(window.twq).toBeUndefined();

    await elb('walker consent', consent);
    load();
    expect(pixel.pageViews()).toHaveLength(1);
    expect(pixel.events()).toMatchObject([{ data: { conversion_id: 'held' } }]);
  });

  it('sends nothing after a withdrawal, and nothing twice on a new grant', async () => {
    const { elb, pixel, load } = await start({ consent });
    await elb(event('page view', 'a'));
    await elb('walker consent', consent);
    load();
    await elb('walker consent', { marketing: false });
    await elb(event('page view', 'b'));
    await elb(event('order complete', 'held'));
    pixel.purchase();
    expect(pixel.sent).toHaveLength(1);

    await elb('walker consent', consent);
    expect(pixel.pageViews()).toHaveLength(1);
    expect(pixel.events()).toMatchObject([{ data: { conversion_id: 'held' } }]);
  });
});

describe('the Event ID', () => {
  it('skips an event no rule maps, with a DEBUG line', async () => {
    const { elb, lines, pixel } = await started({}, ['o8z6j'], Level.DEBUG);
    await elb(event('product view', 'a'));
    expect(pixel.events()).toHaveLength(0);
    expect(lines).toContainEqual(
      expect.objectContaining({
        level: 'DEBUG',
        message: 'X Pixel skipped an event no rule maps',
      }),
    );
  });

  it.each<[string, Rule['settings']]>([
    ['no settings', undefined],
    ['no eventId', { value: 'data.value' }],
    ['a plain text, which is a path', { eventId: LEAD }],
    ['an empty value', { eventId: { value: ' ' } }],
  ])('fails for %s', async (_, settings) => {
    const { elb, pixel } = await started(form({ settings }));
    const result = await elb(event('form submit', 'a'));
    expect(reason(result)).toMatchObject({
      code: 'missing-input',
      message: expect.stringContaining('settings.eventId'),
    });
    expect(pixel.events()).toHaveLength(0);
  });

  it('takes it from the event, in capitals too', async () => {
    const { elb, lines, pixel } = await started(
      form({ settings: { eventId: 'data.conversion' } }),
    );
    const data = { conversion: 'TW-O8Z6J-O8Z22' };
    await elb(event('form submit', 'a', { data }));
    expect(pixel.events()).toMatchObject([{ id: 'TW-O8Z6J-O8Z22' }]);
    expect(lines).toEqual([]);
  });

  it.each(['o8z22', 'Purchase', 'tw-other-o8z22', 'tw-o8z6j-', 'tw-o8z6j-a-b'])(
    'sends %s as mapped and says that X may not count it',
    async (value) => {
      const { elb, lines, pixel } = await started(
        form({ settings: { eventId: { value } } }),
      );
      await elb(event('form submit', 'a'));
      expect(pixel.events()).toMatchObject([{ id: value }]);
      expect(lines).toEqual([
        {
          level: 'ERROR',
          code: 'unconfirmed',
          message:
            'X may not count this event: eventId is no Event ID of the pixel in settings (tw-<pixelId>-...)',
        },
      ]);
    },
  );

  it('names a foreign one also in the minute in which a phone was left out', async () => {
    const { elb, lines } = await started({
      mapping: {
        form: { submit: all() },
        order: { complete: { settings: { eventId: { value: 'Purchase' } } } },
      },
    });
    const data = { user_data: { phone: '040 12345678' } };
    await elb(event('form submit', 'a', { data }));
    await elb(event('order complete', 'b'));
    expect(lines).toMatchObject([
      { level: 'ERROR', code: 'not-sent' },
      { level: 'ERROR', code: 'unconfirmed' },
    ]);
  });
});

describe('parameters', () => {
  const push = async (rule: Rule, data: WalkerOS.Properties, id = 'a') => {
    const flow = await started(form(rule));
    await flow.elb(event('form submit', id, { data }));
    return flow;
  };

  it('counts an event by its id, an order by the mapped one', async () => {
    const plain = await push(lead, {});
    expect(parameters(plain.pixel)).toEqual({ conversion_id: 'a' });

    const order = await push(all(), { conversion_id: 'T1' });
    expect(parameters(order.pixel)).toEqual({ conversion_id: 'T1' });
  });

  it('prefers a setting of the rule to the mapped data', async () => {
    const { pixel } = await push(
      all({ ...lead.settings, value: { value: 7 }, description: 'data.no' }),
      { value: 5, currency: 'EUR', description: 'Spring' },
    );
    expect(parameters(pixel)).toMatchObject({
      value: 7,
      currency: 'EUR',
      description: 'Spring',
    });
  });

  it('leaves out what X has no place for and names the key, never the value', async () => {
    const { lines, pixel } = await push(all(), {
      email: 'secret@shop.example',
      event_id: 'secret',
      status: 'completed',
      search_string: '',
    });
    expect(parameters(pixel)).toEqual({
      conversion_id: 'a',
      status: 'completed',
    });
    expect(lines).toEqual([
      expect.objectContaining({
        level: 'ERROR',
        code: 'not-sent',
        message:
          'X Pixel left out email (not a field of the pixel), event_id (not a field of the pixel)',
      }),
    ]);
  });

  it.each<[string, WalkerOS.Properties]>([
    ['value', { value: '25,42', currency: 'EUR' }],
    ['currency', { value: 5, currency: 'eur' }],
    ['currency (none beside value)', { value: 5 }],
    ['conversion_id', { conversion_id: 12345 }],
    ['contents', { contents: { content_id: 'S1' } }],
    ['contents', { contents: [{ item_id: 'S1', quantity: 1 }] }],
    ['twclid', { twclid: true }],
  ])('sends %s as mapped and warns', async (key, data) => {
    const { lines, pixel } = await push(all(), data);
    expect(parameters(pixel)).toMatchObject(data);
    expect(lines).toEqual([
      {
        level: 'WARN',
        code: 'mapping',
        message: `X Pixel parameters not in the form X documents: ${key}`,
      },
    ]);
  });

  it('takes a complete order as it is, an amount as text too', async () => {
    const data = {
      value: '25.42',
      currency: 'EUR',
      conversion_id: 'T1',
      contents: [{ content_id: 'S1', content_price: 12.71, num_items: 2 }],
      search_string: 'cap',
      twclid: 'click',
      twsid: 'session',
    };
    const { lines, pixel } = await push(all(), data);
    expect(parameters(pixel)).toEqual(data);
    expect(lines).toEqual([]);
  });

  it('sends an amount of 0 and every item', async () => {
    const data: WalkerOS.Properties = {
      value: 0,
      currency: 'EUR',
      contents: [
        { content_id: 'S1', content_type: 'cap', content_group_id: 'G1' },
        { content_id: 'S2' },
      ],
    };
    const { lines, pixel } = await push(all(), data);
    expect(parameters(pixel)).toEqual({ conversion_id: 'a', ...data });
    expect(lines).toEqual([]);
  });
});

describe('the visitor', () => {
  const push = async (
    user: WalkerOS.Property,
    settings: Partial<Settings> = {},
  ) => {
    const { elb, lines, pixel } = await started({
      ...form(lead),
      settings: { pixelId: 'o8z6j', ...settings },
    });
    await elb(event('form submit', 'a', { data: { user } }));
    const { conversion_id, ...params } = parameters(pixel);
    return { lines, params };
  };

  it.each<[WalkerOS.PropertyType, string | undefined]>([
    ['+1 (123) 456-7890', '+11234567890'],
    ['+49 (0)40 / 123 45-678', '+494012345678'],
    ['0049 40 12345678', '+494012345678'],
    ['001 415 555 2671', '+14155552671'],
    [4940123456, '+4940123456'],
    ['494012345678', '+494012345678'],
    ['040 12345678', undefined],
    ['0011 49 40 12345678', undefined],
    ['+49 40 (0) 12345678', undefined],
    ['+494012345678901234', undefined],
    ['call me', undefined],
  ])('puts the phone %s into E.164', async (phone, number) => {
    const { lines, params } = await push({ phone });
    expect(params).toEqual(number ? { phone_number: number } : {});
    expect(lines).toEqual(
      number
        ? []
        : [
            {
              level: 'ERROR',
              code: 'not-sent',
              message:
                'X Pixel left out user_data.phone (no country code, or not E.164)',
            },
          ],
    );
  });

  it('takes nothing from the event that no rule maps', async () => {
    const { elb, lines, pixel } = await started();
    const user = { id: 'secret', email: 'john@shop.example' };
    await elb(event('order complete', 'a', { user }));
    expect(parameters(pixel)).toEqual({ conversion_id: 'a' });
    expect(lines).toEqual([]);
  });

  it('trims the email, puts it in lower case and sends no empty key', async () => {
    const clean = await push({ email: ' John@Shop.example ', phone: '' });
    expect(clean.params).toEqual({ email_address: 'john@shop.example' });
    const empty = await push({ email: '  ', phone: '' });
    expect(empty).toEqual({ lines: [], params: {} });
  });

  it('sends the keys of doNotHash as mapped', async () => {
    const { params } = await push(
      { email: 'ABCDEF', phone: 'abcdef' },
      { doNotHash: ['email', 'phone'] },
    );
    expect(params).toEqual({ email_address: 'ABCDEF', phone_number: 'abcdef' });
  });

  it('names what is no identifier of the pixel, never its value', async () => {
    const { lines, params } = await push({
      twclid: 'click',
      email: ['a@shop.example'],
      external_id: 'secret',
    });
    expect(params).toEqual({ twclid: 'click' });
    expect(lines.map(({ message }) => message)).toEqual([
      'X Pixel left out user_data.email (not one text value), user_data.external_id (not a field of the pixel)',
    ]);
    expect((await push('secret')).lines).toMatchObject([
      { message: 'X Pixel left out user_data (not an object)' },
    ]);
  });
});
