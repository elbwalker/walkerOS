import type { Elb, Mapping, WalkerOS } from '@walkeros/core';
import type { Config, Rule } from '../types';
import { startFlow } from '@walkeros/collector';
import { Level } from '@walkeros/core';
import { destinationOpenAIAds } from '..';
import { examples } from '../dev';
import { event, openai, start } from './pixel';
import { withoutHttps } from './webCrypto';

const consent = { marketing: true };
// sha256('494012345678')
const PHONE =
  '88fba257bbe2f063437147b08ea9cdb298dd80c1bc59cc7e79e770a18e8e75cc';
const reason = (result: Elb.PushResult) => result.failed?.openai?.reason;

/** One rule for `form submit`. */
const form = (rule: Rule): Config => ({
  mapping: { form: { submit: rule }, page: { view: { name: 'page_viewed' } } },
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
        openai: {
          code: destinationOpenAIAds,
          config: {
            loadScript: true,
            settings: { ...examples.minimal.settings },
          },
        },
      },
    });

  afterEach(() => {
    script()?.remove();
    delete window.oaiq;
  });

  it('sends what was pushed before the script arrived, in its order, without an env', async () => {
    const { elb } = await quickStart();
    await elb(event('page view', 'a'));
    await elb(event('order complete', 'b', { data: { id: 'T1' } }));
    expect(script()?.src).toBe('https://bzrcdn.openai.com/sdk/oaiq.min.js');

    const pixel = openai();
    pixel.load(window);
    script()?.dispatchEvent(new Event('load'));
    await elb(event('page view', 'c'));
    pixel.leave();

    expect(pixel.sent.map(({ id }) => id)).toEqual(['a', 'T1', 'c']);
  });

  it('fails the push after the script was blocked', async () => {
    const { elb } = await quickStart();
    await elb(event('page view', 'a'));

    script()?.dispatchEvent(new Event('error'));

    expect(reason(await elb(event('page view', 'b')))).toMatchObject({
      code: 'vendor-not-loaded',
    });
  });

  it("fails without loadScript and leaves the page's own snippet free to run", async () => {
    const { elb } = await startFlow({
      logger: { handler: () => {} },
      destinations: {
        openai: {
          code: destinationOpenAIAds,
          config: { settings: { ...examples.minimal.settings } },
        },
      },
    });

    expect(reason(await elb(event('page view', 'a')))).toMatchObject({
      code: 'vendor-not-ready',
    });
    expect(script()).toBeNull();
    expect(window.oaiq).toBeUndefined();

    // The snippet has run meanwhile
    const pixel = openai();
    pixel.load(window);
    await elb(event('page view', 'b'));
    pixel.leave();
    expect(pixel.sent.map(({ id }) => id)).toEqual(['b']);
  });

  it('starts the pixel with its id alone', async () => {
    const { window } = await start({
      settings: { pixelId: 'one', doNotHash: ['email'] },
    });
    const pixel = openai();
    pixel.load(window);

    expect(pixel.calls).toEqual([['init', { pixelId: 'one' }]]);
  });

  it('sends each event to its own pixel only', async () => {
    const { elb, window } = await start({}, {}, ['one', 'two']);
    const pixel = openai();
    pixel.load(window);
    window.oaiq?.('init', { pixelId: 'of the page' });

    await elb(event('page view', 'a'));
    pixel.leave();

    expect(pixel.sent.map(({ pixel }) => pixel)).toEqual(['one', 'two']);
  });
});

describe('consent', () => {
  it('starts the pixel on the grant, also after a denial of an earlier visit', async () => {
    const { elb, window } = await start({ consent });
    await elb(event('page view', 'held'));
    expect(window.oaiq).toBeUndefined();

    await elb('walker consent', { marketing: true });
    const pixel = openai(true);
    pixel.load(window);
    pixel.leave();

    expect(pixel.sent.map(({ id }) => id)).toEqual(['held']);
  });

  it('tells a withdrawal and sends what was held once on a new grant', async () => {
    const { elb, window } = await start({ consent });
    const pixel = openai();
    await elb('walker consent', { marketing: true });
    pixel.load(window);
    await elb(event('page view', 'a'));
    pixel.leave();

    await elb('walker consent', { marketing: false });
    expect(pixel.calls.slice(-1)).toEqual([['consent', false]]);
    const { queued } = await elb(event('page view', 'b'));
    expect(queued?.openai).toBeDefined();

    await elb('walker consent', { marketing: true });
    pixel.leave();
    expect(pixel.sent.map(({ id }) => id)).toEqual(['a', 'b']);
    expect(pixel.dropped).toEqual([]);
  });

  it('hands over an event that carries its own consent after a withdrawal and says that it is lost', async () => {
    const { elb, lines, window } = await start({ consent });
    const pixel = openai();
    const own = (id: string) => event('page view', id, { consent });
    // No decision of the visitor yet: the pixel runs on the event's consent
    expect((await elb(own('a'))).ok).toBe(true);
    expect(lines).toEqual([]);
    pixel.load(window);
    await elb('walker consent', { marketing: false });

    expect((await elb(own('b'))).ok).toBe(true);
    expect(pixel.dropped).toEqual(['b']);
    expect(lines).toEqual([
      {
        level: 'ERROR',
        code: 'not-sent',
        event: 'page_viewed',
        message: 'OpenAI Ads was told a withdrawal and drops this event',
      },
    ]);
  });

  it('stays granted while one of its keys is', async () => {
    const { elb, window } = await start({
      consent: { marketing: true, analytics: true },
    });
    const pixel = openai();
    pixel.load(window);
    await elb('walker consent', { marketing: true, analytics: true });
    await elb('walker consent', { analytics: false });
    await elb(event('page view', 'a'));
    pixel.leave();

    expect(pixel.sent.map(({ id }) => id)).toEqual(['a']);
  });

  it('leaves the pixel alone for a key it does not wait for, and without config.consent', async () => {
    const gated = await start({ consent });
    const open = await start();
    const pixels = [gated, open].map(({ window }) => {
      const pixel = openai();
      pixel.load(window);
      return pixel;
    });
    await gated.elb('walker consent', { marketing: true });
    for (const { elb } of [gated, open]) {
      await elb(event('page view', 'a'));
      await elb('walker consent', { analytics: false });
    }

    const told = pixels.map(({ calls }) =>
      calls.filter(([command]) => command === 'consent'),
    );
    expect(told).toEqual([[['consent', true]], []]);
  });

  it('reports a decision the pixel does not take', async () => {
    const { elb, lines } = await start(
      { consent },
      {
        oaiq: (...[command, value]: unknown[]) => {
          if (command === 'consent' && value === false) throw new Error('no');
        },
      },
    );
    await elb('walker consent', { marketing: true });
    await elb(event('page view', 'a'));
    await elb('walker consent', { marketing: false });

    expect(lines).toEqual([
      expect.objectContaining({ level: 'ERROR', code: 'consent-not-applied' }),
    ]);
  });
});

/** What one form sends with these mapped values, and the lines of the push. */
async function sendForm(
  name: string,
  values: WalkerOS.Properties,
  config: Config = {},
) {
  const map = Object.fromEntries(
    Object.keys(values).map((key) => [key, `data.${key}`]),
  );
  const { elb, lines, window } = await start({
    ...form({ name, data: { map } }),
    ...config,
  });
  const pixel = openai();
  pixel.load(window);
  await elb(event('form submit', 'a', { data: values }));
  pixel.leave();
  return { ...pixel, lines };
}

describe('the visitor', () => {
  const email = (value: string) => ({ user: { email: value } });
  const byEmail = form({
    name: 'lead_created',
    data: { map: { email: 'user.email' } },
  });

  it('keeps the email of a lead that still waits when a page view follows', async () => {
    const { elb, window } = await start({
      mapping: {
        ...byEmail.mapping,
        page: {
          view: {
            name: 'page_viewed',
            data: { map: { external_id: 'user.id' } },
          },
        },
      },
    });
    const pixel = openai();
    pixel.load(window);

    await elb(event('page view', 'a', { user: { id: 'v1' } }));
    await elb(
      event('form submit', 'b', { user: { id: 'v1', email: 'a@example.com' } }),
    );
    await elb(event('page view', 'c', { user: { id: 'v1' } }));
    await elb(event('page view', 'd'));
    pixel.leave();

    expect(pixel.sent).toHaveLength(4);
    expect(Object.keys(pixel.sent[1].user ?? {}).sort()).toEqual([
      'email_sha256',
      'external_id_sha256',
    ]);
    expect(pixel.calls.filter(([command]) => command === 'init')).toHaveLength(
      3,
    );
  });

  it('keeps the email of a lead when another flow of the page names the visitor of the same pixel', async () => {
    const leads = await start(byEmail);
    const views = await start({}, leads.window);
    const pixel = openai();
    pixel.load(leads.window);

    await leads.elb(event('form submit', 'a', email('a@example.com')));
    await views.elb(event('page view', 'b', { user: { id: 'v1' } }));
    pixel.leave();

    expect(Object.keys(pixel.sent[0].user ?? {}).sort()).toEqual([
      'email_sha256',
      'external_id_sha256',
    ]);
  });

  it('tells each pixel of the page only what its own step maps', async () => {
    const window = {};
    const own = (pixelId: string, map: Mapping.Map) =>
      start(
        {
          ...form({ name: 'lead_created', data: { map } }),
          settings: { pixelId },
        },
        window,
      );
    const one = await own('one', { email: 'user.email' });
    const two = await own('two', { external_id: 'user.id' });
    const pixel = openai();
    pixel.load(window);

    const lead = event('form submit', 'a', {
      user: { id: 'v1', email: 'a@example.com' },
    });
    await one.elb(lead);
    await two.elb(lead);
    pixel.leave();

    expect(
      pixel.sent.map(({ pixel, user }) => [pixel, Object.keys(user ?? {})]),
    ).toEqual([
      ['one', ['email_sha256']],
      ['two', ['external_id_sha256']],
    ]);
  });

  it('starts anew for another person', async () => {
    const { elb, window } = await start(
      form({
        name: 'lead_created',
        data: { map: { email: 'user.email', city: 'user.city' } },
      }),
    );
    const pixel = openai();
    pixel.load(window);

    await elb(
      event('form submit', 'a', {
        user: { email: 'a@example.com', city: 'Ulm' },
      }),
    );
    await elb(event('form submit', 'b', email('b@example.com')));
    pixel.leave();

    expect(Object.keys(pixel.sent[1].user ?? {})).toEqual(['email_sha256']);
  });

  it('adds what config.data maps to the rules of the package', async () => {
    const { elb, window } = await start({
      data: { map: { email: 'user.email' } },
    });
    const pixel = openai();
    pixel.load(window);

    await elb(
      event('page view', 'a', { user: { id: 'v1', email: 'a@example.com' } }),
    );
    pixel.leave();

    expect(pixel.sent).toMatchObject([
      {
        name: 'page_viewed',
        user: {
          email_sha256: expect.any(String),
          external_id_sha256: expect.any(String),
        },
      },
    ]);
  });

  // Hashes of 494012345678, josé and A-1
  it.each<[string, string, string]>([
    ['phone', '+49 (0)40 1234-5678', PHONE],
    ['phone', '0049 40 12345678', PHONE],
    ['phone', '(+49) 40.123456.78', PHONE],
    [
      'first_name',
      ' José ',
      'd994e1d001886fe5b45b1267bd1fa2b752ac50742579bd3dad7b2a2aa0ed6866',
    ],
    [
      'external_id',
      ' A-1 ',
      'bc4e7be982ab79ec4fb6388a6153e03ba1c5e60486b2119062654c326bf5db5c',
    ],
  ])(
    'hashes the %s %p in the form OpenAI asks for',
    async (key, value, hash) => {
      const { sent, lines } = await sendForm('lead_created', { [key]: value });

      expect(Object.values(sent[0].user ?? {})).toEqual([hash]);
      expect(lines).toEqual([]);
    },
  );

  it.each<[string, WalkerOS.Property, string]>([
    ['phone', '040 12345678', 'no country code, or not 8 to 15 digits'],
    ['phone', '(0)40 12345678', 'no country code, or not 8 to 15 digits'],
    ['phone', '0 0151 23456789', 'no country code, or not 8 to 15 digits'],
    ['phone', '0011 61 412 345 678', 'no country code, or not 8 to 15 digits'],
    ['phone', '+49 40 (0) 1234567', 'no country code, or not 8 to 15 digits'],
    ['email', ['a@example.com', 'b@example.com'], 'not one text value'],
    ['first_name', '...', 'nothing left after normalizing'],
    ['country', 'Germany', 'not a two-letter code'],
  ])(
    'sends the event without the %s %p and names it',
    async (key, value, why) => {
      const { sent, lines } = await sendForm('lead_created', { [key]: value });

      expect(sent).toMatchObject([{ id: 'a', user: undefined }]);
      expect(lines).toEqual([
        {
          level: 'ERROR',
          code: 'not-sent',
          event: 'lead_created',
          message: `OpenAI Ads left out ${key} (${why})`,
        },
      ]);
    },
  );

  it('hashes nothing doNotHash names', async () => {
    const { sent } = await sendForm(
      'lead_created',
      { email: PHONE },
      { settings: { pixelId: 'openai', doNotHash: ['email'] } },
    );

    expect(sent[0].user).toEqual({ email_sha256: PHONE });
  });

  it('names the email a page without HTTPS cannot hash', async () => {
    const restore = withoutHttps();
    const { sent, lines } = await sendForm('lead_created', {
      email: 'a@example.com',
    });
    restore();

    expect(sent).toMatchObject([{ id: 'a', user: undefined }]);
    expect(lines).toEqual([
      expect.objectContaining({ level: 'ERROR', code: 'not-sent' }),
    ]);
  });
});

describe('values', () => {
  it.each<[WalkerOS.Property, string, number]>([
    [25.99, 'EUR', 2599],
    ['19.90', 'eur', 1990],
    [0.29, 'USD', 29],
    [8900, 'JPY', 8900],
    [1.234, 'KWD', 1234],
    [0, 'EUR', 0],
  ])('sends %p %s as %p', async (value, currency, amount) => {
    const { sent, lines } = await sendForm('order_created', {
      amount: value,
      currency,
    });

    expect(sent).toMatchObject([
      { data: { type: 'contents', amount, currency: currency.toUpperCase() } },
    ]);
    expect(lines).toEqual([]);
  });

  it('sends an amount below zero and warns, because OpenAI counts it as 0', async () => {
    const { sent, lines } = await sendForm('order_created', {
      amount: -5,
      currency: 'EUR',
    });

    expect(sent).toMatchObject([{ data: { amount: -500 } }]);
    expect(lines).toEqual([
      expect.objectContaining({ level: 'WARN', code: 'mapping' }),
    ]);
  });

  it.each<[string, WalkerOS.Properties, string]>([
    ['a comma', { amount: '25,99', currency: 'EUR' }, 'amount (not a number)'],
    ['no currency', { amount: 25.99 }, 'amount (no ISO 4217 currency)'],
    [
      'a wrong currency',
      { amount: 25.99, currency: 'EURO' },
      'currency (not an ISO 4217 code), amount (no ISO 4217 currency)',
    ],
    [
      'an item without a currency',
      { contents: [{ id: 'A', amount: 5 }] },
      'contents amount (no ISO 4217 currency)',
    ],
  ])(
    'hands over the order with %s as mapped and says that it may be lost',
    async (_, values, why) => {
      const { calls, dropped, lines } = await sendForm('order_created', values);

      expect(calls.slice(-1)).toEqual([
        [
          'measureSingle',
          'openai',
          'order_created',
          { type: 'contents', ...values },
          { event_id: 'a' },
        ],
      ]);
      expect(dropped).toEqual(['a']);
      expect(lines).toEqual([
        {
          level: 'ERROR',
          code: 'not-sent',
          event: 'order_created',
          message: `OpenAI Ads may drop this event for a value sent as mapped: ${why}`,
        },
      ]);
    },
  );

  // The pixel has no place for these; with them it would drop the whole event
  it.each<[string, WalkerOS.Properties, string]>([
    [
      'a field of its own',
      { order_id: 'T1' },
      'order_id (not a field of the pixel)',
    ],
    ['a plan', { plan_id: 'pro' }, 'plan_id (not on contents events)'],
    [
      'one item as contents',
      { contents: { id: 'A' } },
      'contents (not a list)',
    ],
    [
      'a server field, a part of a piece and a broken item',
      { contents: [{ id: 'A', group_id: 'G', quantity: 1.5 }, 'B'] },
      'contents group_id (not a field of the pixel), contents quantity (not a whole number), contents (an item is not an object)',
    ],
    [
      'less than no piece',
      { contents: [{ id: 'A', quantity: -1 }] },
      'contents quantity (not a whole number)',
    ],
    ['a list as id', { id: ['a'] }, 'id (not text)'],
  ])(
    'sends the order with %s without it and names it',
    async (_, values, why) => {
      const { sent, dropped, lines } = await sendForm('order_created', values);

      expect(sent).toHaveLength(1);
      expect(dropped).toEqual([]);
      expect(lines).toEqual([
        {
          level: 'ERROR',
          code: 'not-sent',
          event: 'order_created',
          message: `OpenAI Ads left out ${why}`,
        },
      ]);
    },
  );

  it('turns numbers of a shop into the text OpenAI wants', async () => {
    const { sent, lines } = await sendForm('order_created', {
      id: 1001,
      contents: [{ id: 42, name: 'Cap', quantity: '2' }],
    });

    expect(sent).toMatchObject([
      {
        id: '1001',
        data: { contents: [{ id: '42', name: 'Cap', quantity: 2 }] },
      },
    ]);
    expect(lines).toEqual([]);
  });

  it('sends an order without products without an item', async () => {
    const { elb, lines, window } = await start();
    const pixel = openai();
    pixel.load(window);
    await elb(event('order complete', 'a', { data: { id: 'T1' } }));
    await elb(event('product view', 'b', { data: {} }));
    pixel.leave();

    expect(pixel.sent.map(({ data }) => data)).toEqual([
      { type: 'contents' },
      { type: 'contents' },
    ]);
    expect(lines).toEqual([]);
  });

  it.each([
    'page_viewed',
    'contents_viewed',
    'items_added',
    'checkout_started',
    'order_created',
    'lead_created',
    'registration_completed',
    'appointment_scheduled',
    'subscription_created',
    'trial_started',
  ])('sends %s in the form the pixel takes', async (name) => {
    const { sent, dropped } = await sendForm(name, {});

    expect(sent).toMatchObject([{ name }]);
    expect(dropped).toEqual([]);
  });

  it('sends a plan and its items on a custom event', async () => {
    const { sent, lines } = await sendForm('Trial extended', {
      plan_id: 'pro',
      contents: [{ id: 'A' }],
    });

    expect(sent).toMatchObject([
      { name: 'custom', data: { plan_id: 'pro', contents: [{ id: 'A' }] } },
    ]);
    expect(lines).toEqual([]);
  });

  it.each(['custom', 'a'.repeat(65)])(
    'fails an event named %p, which the pixel does not take',
    async (name) => {
      const { elb } = await start(form({ name }));

      expect(reason(await elb(event('form submit', 'a')))).toMatchObject({
        code: 'missing-input',
      });
    },
  );

  it('leaves the items off an event that takes none', async () => {
    const { sent, lines } = await sendForm('lead_created', {
      contents: [{ id: 'A' }],
    });

    expect(sent).toHaveLength(1);
    expect(lines[0].message).toContain('not on customer_action events');
  });

  it('skips an event no rule of the user names, with a DEBUG line', async () => {
    const { elb, lines, window } = await start(
      form({ name: 'lead_created' }),
      {},
      ['openai'],
      Level.DEBUG,
    );
    const pixel = openai();
    pixel.load(window);

    const result = await elb(event('order complete', 'a'));
    pixel.leave();

    expect(result.ok).toBe(true);
    expect(pixel.sent).toEqual([]);
    expect(lines).toContainEqual(
      expect.objectContaining({
        level: 'DEBUG',
        message: 'OpenAI Ads skipped an event no rule maps',
      }),
    );
  });
});
