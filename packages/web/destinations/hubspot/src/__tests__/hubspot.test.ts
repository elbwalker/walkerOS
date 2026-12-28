import type { Rule } from '../types';
import {
  consent,
  event,
  HUB,
  reason,
  SILENT,
  start,
  started,
  tick,
} from './page';

const JOHN = { email: 'John@shop.example', firstname: 'John' };
const lead = (data = {}) => event('form submit', data);
const rule = (form: Rule) => ({ mapping: { form: { submit: form } } });
const LEAD = `pe${HUB}_lead_sent`;
const banner = `cookieBanner-${HUB}`;

beforeEach(() => {
  jest.useRealTimers();
});

describe("HubSpot's scripts", () => {
  it('loads nothing before the yes', async () => {
    const { elb, page, window } = await start();
    await elb(event('page view'));
    expect(page.ids()).toEqual([]);
    expect(window._hsq).toBeUndefined();
  });

  it.each([
    [{}, 'https://js.hs-scripts.com/12345678.js'],
    [{ region: 'eu1' }, 'https://js-eu1.hs-scripts.com/12345678.js'],
    [
      { businessUnitId: '7' },
      'https://js.hs-scripts.com/12345678.js?businessUnitId=7',
    ],
  ])('loads the script of %j', async (settings, src) => {
    const { page } = await started({ settings: { hubId: HUB, ...settings } });
    expect(page.loaders().map((script) => script.src)).toEqual([src, src]);
  });

  it('keeps the forms and ads scripts out, and the own list of the page', async () => {
    const { page, window } = await started({}, [HUB], {
      disabledHsPopups: ['LIVE_CHAT'],
    });
    expect(
      page.ids().filter((id) => id === `CollectedForms-${HUB}`),
    ).toHaveLength(1);
    expect(window.disabledHsPopups).toEqual(['LIVE_CHAT', 'ADS']);
  });

  it('brings the analytics script after the consent script, with all that waited', async () => {
    const { elb, hubspot, load, page, window } = await start();
    await elb('walker consent', consent);
    await elb(event('page view'));
    await elb(lead(JOHN));
    await load();
    expect(hubspot.sent).toEqual([]);

    hubspot.startConsent();
    await load();
    // Without the flag HubSpot's own banner setting replaces the consent
    expect(window.disableHubSpotCookieBanner).toBe(true);
    expect(hubspot.sent).toEqual([
      expect.objectContaining({ what: 'view', agreed: true, person: JOHN }),
      expect.objectContaining({ name: LEAD, agreed: true, person: JOHN }),
    ]);
    expect(page.loaders()).toHaveLength(2);
  });

  it.each(['loader', 'second loader', 'hs-analytics'])(
    'fails the pushes after the %s was blocked',
    async (script) => {
      const { elb, hubspot, lines, load, page } = await start();
      await elb('walker consent', consent);
      if (script !== 'loader') {
        await load();
        hubspot.startConsent();
      }
      if (script === 'hs-analytics') {
        await load();
        page.fire('error', script);
      } else page.fireOn(page.loaders().pop(), 'error');

      // Also on a page where no event follows
      const line = { level: 'ERROR', code: 'vendor-not-loaded' };
      expect(lines).toEqual([
        { ...line, message: expect.stringContaining('may be lost') },
      ]);
      expect(reason(await elb(lead(JOHN)))).toMatchObject({
        code: 'vendor-not-loaded',
      });
      expect(lines).toHaveLength(1);
    },
  );

  it('fails the pushes after a block without a consent key as well', async () => {
    const { elb, load, page } = await start({ consent: undefined });
    await load();
    page.fire('error', 'hs-analytics');
    expect(reason(await elb(lead(JOHN)))).toMatchObject({
      code: 'vendor-not-loaded',
    });
  });

  it.each([
    ['blocked', ['hs-analytics', banner], 'error'],
    ['empty', ['hs-analytics', banner], 'load'],
    ['missing', ['hs-analytics'], undefined],
  ] as const)(
    'sends without agreement and says so when the consent script is %s',
    async (_, ids, outcome) => {
      const { elb, hubspot, lines, load, page } = await start();
      await elb('walker consent', consent);
      await elb(lead(JOHN));
      await load([...ids]);
      if (outcome) page.fire(outcome, banner);
      await load();

      expect(hubspot.sent).toMatchObject([
        { what: 'view', agreed: false },
        { what: 'event', agreed: false },
      ]);
      expect(lines).toEqual([
        expect.objectContaining({
          level: 'ERROR',
          code: 'consent-not-applied',
        }),
      ]);
    },
  );

  it('hears of a missing consent script also after the timeout, and by the loader of the page', async () => {
    const late = await start({ timeout: 5 });
    await late.elb('walker consent', consent);
    await new Promise((resolve) => setTimeout(resolve, 20));
    await late.load(['hs-analytics']);
    expect(late.lines).toMatchObject([{ code: 'consent-not-applied' }]);

    const { elb, lines, page } = await start();
    page.add('own', '//js-na1.hs-scripts.com/12345678.js');
    await elb('walker consent', consent);
    page.fire('load', 'own');
    expect(lines).toMatchObject([{ code: 'consent-not-applied' }]);
  });

  it('waits for the page before it calls the consent script empty', async () => {
    const { elb, hubspot, lines, load, page } = await start();
    await elb('walker consent', consent);
    await load();
    page.document.readyState = 'loading';
    page.fire('load', banner);
    expect(lines).toEqual([]);

    hubspot.startConsent();
    page.fire('DOMContentLoaded');
    await load();
    expect(lines).toEqual([]);
    expect(hubspot.views()).toMatchObject([{ agreed: true }]);
  });

  it('sends after a no and a new yes when the consent script is blocked', async () => {
    const { elb, hubspot, load, page } = await start();
    await elb('walker consent', consent);
    await load();
    await elb('walker consent', { marketing: false });
    page.fire('error', banner);
    expect(page.loaders()).toHaveLength(1);
    await elb('walker consent', consent);
    await load();
    expect(hubspot.views()).toHaveLength(1);
  });

  it("fails without loadScript until the page's own code has run", async () => {
    const { elb, hubspot, page, window } = await start({ loadScript: false });
    await elb('walker consent', consent);
    const notReady = { code: 'vendor-not-ready' };
    expect(reason(await elb(lead(JOHN)))).toMatchObject(notReady);
    // As an embedded HubSpot form leaves it
    window._hsq = [];
    expect(reason(await elb(lead(JOHN)))).toMatchObject(notReady);
    hubspot.start();
    expect(reason(await elb(lead(JOHN)))).toBeUndefined();
    expect(window.disabledHsPopups).toBeUndefined();
    expect(page.ids()).toEqual([]);
    // The page's own script is the page's own matter
    page.add('hs-analytics');
    page.fire('error', 'hs-analytics');
    expect(reason(await elb(lead(JOHN)))).toBeUndefined();
  });

  it('adds no page view on a page where HubSpot already runs', async () => {
    const { elb, hubspot, load, page } = await start();
    page.add('hs-analytics');
    page.add(banner);
    hubspot.start();
    hubspot.startConsent();
    await elb('walker consent', consent);
    await load();
    await elb(event('page view'));
    expect(hubspot.views()).toHaveLength(1);
    expect(page.loaders()).toHaveLength(1);
  });

  it('takes one hub per page and says which one it is', async () => {
    const { elb, hubspot, lines } = await started({}, [HUB, '87654321']);
    const result = await elb(lead(JOHN));
    expect(reason(result, 'hs1')).toMatchObject({
      code: 'config',
      message: expect.stringMatching(/12345678, not 87654321/),
    });
    expect(hubspot.events()).toHaveLength(1);
    expect(lines).toEqual([expect.objectContaining({ code: 'config' })]);
  });

  it.each([
    '//js-eu1.hs-scripts.com/87654321.js',
    'https://shop.example/hs/scriptloader/87654321.js',
  ])('fails beside the hub of %s', async (src) => {
    const { elb, page } = await start();
    page.add('own', src);
    await elb('walker consent', consent);
    expect(reason(await elb(lead(JOHN)))).toMatchObject({
      code: 'config',
      message: expect.stringMatching(/87654321, not 12345678/),
    });
  });

  it.each([
    { settings: { hubId: HUB, businessUnitId: '7' } },
    { settings: { hubId: HUB, region: 'eu1' } },
    { consent: { analytics: true } },
  ])('takes one hub with one setup per page, not also %j', async (second) => {
    const { elb } = await started({}, [HUB, HUB], {}, second);
    await elb('walker consent', { analytics: true });
    expect(reason(await elb(lead(JOHN)), 'hs1')).toMatchObject({
      code: 'config',
      message: expect.stringContaining('other options'),
    });
  });

  it('fails without a Hub ID', async () => {
    const { elb } = await start({ settings: undefined });
    await elb('walker consent', consent);
    expect(reason(await elb(lead(JOHN)))).toMatchObject({ code: 'config' });
  });
});

describe('page views', () => {
  it('counts each new address and not the same one twice', async () => {
    const { elb, go, hubspot } = await started();
    await elb(event('page view'));
    go('/search?q=1#top');
    await elb(event('page view'));
    await elb(event('page view'));
    go('/');
    await elb(event('page view'));
    expect(hubspot.views().map(({ name }) => name)).toEqual([
      'https://example.com/',
      '/search?q=1',
      '/',
    ]);
  });

  it("leaves the first one to HubSpot while its script waits, with the route's address", async () => {
    const { elb, go, hubspot, load } = await start();
    await elb('walker consent', consent);
    await load();
    go('/docs');
    await elb(event('page view'));
    hubspot.startConsent();
    await load();
    expect(hubspot.views().map(({ name }) => name)).toEqual(['/docs']);
  });

  it.each([undefined, 'https://example.com/?utm_source=news'])(
    'keeps the landing page for its campaign, or the one the page noted: %s',
    async (__hsInitialUrl) => {
      const { elb, go, window } = await start({}, [HUB], { __hsInitialUrl });
      await elb('walker consent', consent);
      go('/docs');
      expect(window.__hsInitialUrl).toBe(
        __hsInitialUrl ?? 'https://example.com/',
      );
    },
  );

  describe.each([true, false])(
    'on a page that runs HubSpot itself, with loadScript %s',
    (loadScript) => {
      const LANDING = 'https://example.com/';
      /** What HubSpot has counted after the yes, all with the page's script. */
      const views = async (
        before: (flow: Awaited<ReturnType<typeof start>>) => void,
      ) => {
        const flow = await start({ loadScript });
        flow.page.add('hs-analytics');
        flow.page.add(banner);
        before(flow);
        flow.hubspot.startConsent();
        await flow.elb('walker consent', consent);
        await flow.load();
        await flow.elb(event('page view'));
        return flow.hubspot.views().map(({ name }) => name);
      };

      it('counts a route that came before the yes', async () => {
        expect(
          await views(({ go, hubspot }) => {
            hubspot.start();
            go('/docs');
            // An event of the page is no page view
            hubspot.run(['trackCustomBehavioralEvent', { name: 'own' }]);
          }),
        ).toEqual([LANDING, '/docs']);
      });

      it.each(['/#a', '/?q=1'])(
        'counts nothing twice when the address becomes %s',
        async (path) => {
          expect(
            await views(({ go, hubspot }) => {
              hubspot.start();
              go(path);
            }),
          ).toEqual([LANDING]);
        },
      );

      it("goes on when HubSpot's log is not the one it was", async () => {
        let said: unknown[] | undefined;
        const counted = await views(({ hubspot, lines, window }) => {
          said = lines;
          hubspot.start();
          Object.assign(window, { __hsPixelLog: {} });
        });
        expect(counted).toEqual([LANDING]);
        expect(said).toEqual([]);
      });

      it('counts a route once that came before the script started', async () => {
        expect(
          await views(({ go, hubspot }) => {
            go('/docs');
            hubspot.start();
          }),
        ).toEqual(['https://example.com/docs']);
      });

      it('counts a route once that the page has counted itself', async () => {
        expect(
          await views(({ go, hubspot }) => {
            hubspot.start();
            go('/docs');
            hubspot.run(['setPath', '/docs']);
            hubspot.run(['trackPageView']);
          }),
        ).toEqual([LANDING, '/docs']);
      });

      it.each([[[HUB]], [[HUB, HUB]]])(
        'counts the page an earlier no kept back, for the steps %s',
        async (hubs) => {
          const { elb, go, hubspot, page } = await start({ loadScript }, hubs);
          page.document.cookie = SILENT;
          page.add('hs-analytics');
          page.add(banner);
          hubspot.start();
          hubspot.startConsent();
          await elb(event('page view'));
          await elb('walker consent', consent);
          await elb(event('page view'));
          go('/docs');
          await elb(event('page view'));
          expect(hubspot.views().map(({ name }) => name)).toEqual([
            '/',
            '/docs',
          ]);
        },
      );

      it('counts nothing twice when the no came after the page view', async () => {
        expect(
          await views(({ hubspot }) => {
            hubspot.start();
            hubspot.run(['doNotTrack']);
          }),
        ).toEqual([LANDING]);
      });

      it('leaves that page to a script that starts after the new yes', async () => {
        const { elb, hubspot, page } = await start({ loadScript });
        page.document.cookie = SILENT;
        page.add('hs-analytics');
        page.add(banner);
        page.add('own', `https://js.hs-scripts.com/${HUB}.js`);
        await elb('walker consent', consent);
        hubspot.start();
        hubspot.startConsent();
        await elb(event('page view'));
        expect(hubspot.views()).toHaveLength(1);
      });
    },
  );

  it('is counted for the first page when no event waits for it', async () => {
    const { hubspot } = await started({
      mapping: { page: { view: { ignore: true } } },
    });
    expect(hubspot.views()).toHaveLength(1);
  });

  it('is not counted under a silent rule', async () => {
    const { elb, go, hubspot } = await started({
      mapping: { page: { view: { silent: true } } },
    });
    go('/docs');
    await elb(event('page view'));
    expect(hubspot.views()).toHaveLength(1);
  });

  it('is one of all steps of a hub', async () => {
    const { elb, go, hubspot } = await started({}, [HUB, HUB]);
    go('/docs');
    await elb(event('page view'));
    expect(hubspot.views()).toHaveLength(2);
  });

  it('sends an event only when its rule names one, by the setting or the rule name', async () => {
    const named = await started({
      mapping: {
        page: { view: { settings: { eventName: 'pricing_viewed' } } },
      },
    });
    expect(named.hubspot.events()).toMatchObject([
      { name: `pe${HUB}_pricing_viewed` },
    ]);

    const renamed = await started({
      mapping: { page: { view: { name: 'pricing_viewed' } } },
    });
    expect(renamed.hubspot.views()).toHaveLength(1);
    expect(renamed.hubspot.events()).toMatchObject([
      { name: `pe${HUB}_pricing_viewed` },
    ]);
  });

  it.each([
    { data: { map: { theme: 'data.theme' } } },
    { settings: { properties: { map: { theme: 'data.theme' } } } },
  ])('says that a page view has no place for the data of %j', async (view) => {
    const { hubspot, lines } = await started({ mapping: { page: { view } } });
    expect(hubspot.events()).toHaveLength(0);
    expect(lines).toEqual([
      expect.objectContaining({ level: 'ERROR', code: 'not-sent' }),
    ]);
  });
});

describe('events', () => {
  it.each([
    [{ settings: { eventName: 'lead_sent' }, name: 'other' }, 'lead_sent'],
    [{ name: 'Lead Sent' }, 'lead_sent'],
    [{}, 'form_submit'],
  ])('is named by %j', async (form, name) => {
    const { elb, hubspot } = await started(rule(form));
    await elb(lead());
    expect(hubspot.events()).toMatchObject([{ name: `pe${HUB}_${name}` }]);
  });

  it('sends every value as text and leaves out what is missing', async () => {
    const { elb, hubspot, lines } = await started(
      rule({
        data: {
          fn: () => ({ zero: 0, no: false, none: undefined, vip: true }),
        },
        settings: { properties: { map: { vip: { value: 'own' } } } },
      }),
    );
    await elb(lead());
    expect(hubspot.events()[0].properties).toEqual({
      zero: '0',
      no: 'false',
      vip: 'own',
    });
    expect(lines).toEqual([]);
  });

  it('leaves out a null, which include brings along', async () => {
    const { elb, hubspot } = await started(rule({ include: ['data'] }));
    await elb(lead({ empty: null, zero: 0 }));
    expect(hubspot.events()[0].properties).toEqual({ data_zero: '0' });
  });

  it.each([
    [{ list: ['a'] }, 'WARN', 'mapping', /data\.list/],
    [{ long: 'x'.repeat(257) }, 'WARN', 'mapping', /data\.long/],
    [{ 'Order ID': 'secret' }, 'ERROR', 'unconfirmed', /data\.Order ID/],
  ])(
    'sends %j as mapped and names the key once, never the value',
    async (data, level, code, message) => {
      const { elb, hubspot, lines } = await started(rule({ data: 'data' }));
      await elb(event('form submit', data));
      expect(Object.keys(hubspot.events()[0].properties ?? {})).toEqual(
        Object.keys(data),
      );
      expect(lines).toEqual([
        { level, code, message: expect.stringMatching(message) },
      ]);
      expect(lines[0].message).not.toMatch(/secret|xxx/);
    },
  );

  it.each([LEAD, 'Lead', '1_lead', 'x'.repeat(51), 'lead-sent'])(
    'sends the name %s and says that HubSpot cannot hold it',
    async (eventName) => {
      const { elb, hubspot, lines } = await started(
        rule({ settings: { eventName } }),
      );
      await elb(lead());
      expect(hubspot.events()).toMatchObject([
        { name: `pe${HUB}_${eventName}` },
      ]);
      expect(lines).toEqual([
        expect.objectContaining({ level: 'ERROR', code: 'unconfirmed' }),
      ]);
    },
  );
});

describe('the contact', () => {
  it('is told once and again when a field changes', async () => {
    const { elb, hubspot, window } = await started();
    const push = jest.spyOn(window._hsq ?? { push: () => {} }, 'push');
    await elb(lead(JOHN));
    await elb(lead(JOHN));
    // identify and two events
    expect(push).toHaveBeenCalledTimes(3);
    await elb(lead({ ...JOHN, firstname: 'Johnny' }));
    expect(push).toHaveBeenCalledTimes(5);
    expect(hubspot.events()[2]).toMatchObject({
      person: { firstname: 'Johnny' },
      visitor: 1,
    });
  });

  it('stays with its event while the queue waits', async () => {
    const ann = { email: 'ann@shop.example' };
    const { elb, hubspot, load } = await start();
    await elb('walker consent', consent);
    await elb(lead(JOHN));
    await elb('walker consent', { marketing: false });
    await elb('walker consent', consent);
    await elb(lead(ann));
    await elb(lead({ ...ann, firstname: 'Ann' }));
    await load();
    hubspot.startConsent();
    await load();
    expect(hubspot.events().map(({ person }) => person)).toEqual([
      JOHN,
      ann,
      { ...ann, firstname: 'Ann' },
    ]);
  });

  it('stays with its event when two forms are sent together', async () => {
    const { elb, hubspot } = await started();
    await Promise.all([
      elb(lead(JOHN)),
      elb(lead({ email: 'ann@shop.example' })),
    ]);
    expect(hubspot.events()).toMatchObject([
      { person: JOHN, visitor: 1 },
      { person: { email: 'ann@shop.example' }, visitor: 2 },
    ]);
  });

  it('is another visitor with another email, not with another spelling', async () => {
    const { elb, hubspot } = await started();
    await elb(lead(JOHN));
    await elb(lead({ email: ' john@SHOP.example' }));
    await elb(lead({ email: 'ann@shop.example' }));
    await elb(lead({ email: 'ann@shop.example' }));
    expect(hubspot.events().map(({ visitor }) => visitor)).toEqual([
      1, 1, 2, 2,
    ]);
    expect(hubspot.events()[2].person).toEqual({ email: 'ann@shop.example' });
  });

  it('leaves with a page view when no event is sent', async () => {
    const { elb, hubspot } = await started(
      rule({
        silent: true,
        settings: { identify: { map: { email: 'data.email' } } },
      }),
    );
    await elb(lead(JOHN));
    await elb(lead(JOHN));
    expect(hubspot.events()).toHaveLength(0);
    expect(hubspot.views()).toMatchObject([
      { visitor: 1 },
      { person: { email: JOHN.email } },
    ]);
  });

  it('goes along with the first page view, which stays one', async () => {
    const { hubspot } = await started({
      settings: {
        hubId: HUB,
        identify: { map: { email: { value: 'a@b.example' } } },
      },
    });
    expect(hubspot.views()).toMatchObject([
      { person: { email: 'a@b.example' } },
    ]);
  });

  it('comes from the settings, and a rule of its own wins', async () => {
    const { elb, hubspot } = await started({
      settings: { hubId: HUB, identify: { map: { email: 'user.email' } } },
    });
    await elb({ ...lead(JOHN), user: { email: 'user@shop.example' } });
    expect(hubspot.events()[0].person).toEqual(JOHN);
  });

  it('names a field beside email and properties as not sent', async () => {
    const { elb, hubspot, lines } = await started(
      rule({
        settings: {
          identify: { map: { email: 'data.email', city: 'data.city' } },
        },
      }),
    );
    await elb(lead({ ...JOHN, city: 'Hamburg' }));
    expect(hubspot.events()[0].person).toEqual({ email: JOHN.email });
    expect(lines).toEqual([
      {
        level: 'ERROR',
        code: 'not-sent',
        message: expect.stringContaining('identify.city'),
      },
    ]);
  });

  it.each([{ identify: 'data.email' }, { properties: 'data.email' }])(
    'names %j as not sent, a text where an object belongs',
    async (settings) => {
      const { elb, hubspot, lines } = await started(rule({ settings }));
      await elb(lead(JOHN));
      expect(hubspot.events()).toMatchObject([{ properties: {} }]);
      expect(lines).toMatchObject([{ level: 'ERROR', code: 'not-sent' }]);
      expect(lines[0].message).not.toContain(JOHN.email);
    },
  );

  it('needs an email', async () => {
    const { elb, hubspot, lines } = await started();
    await elb(lead({ email: ' ', firstname: 'John' }));
    expect(hubspot.events()).toHaveLength(1);
    expect(hubspot.events()[0].person).toBeUndefined();
    expect(lines).toEqual([]);
  });
});

describe('consent', () => {
  it('sends nothing after a no, not even what the page itself pushes', async () => {
    const { elb, hubspot, window } = await started();
    await elb('walker consent', { marketing: false });
    window._hsq?.push(['trackPageView']);
    await elb(lead(JOHN));
    expect(hubspot.sent).toHaveLength(1);
  });

  it('says that an event with a consent of its own is lost after a no', async () => {
    const { elb, hubspot, lines } = await started();
    await elb('walker consent', { marketing: false });
    await elb({ ...lead(JOHN), consent });
    expect(hubspot.events()).toHaveLength(0);
    expect(lines).toMatchObject([{ level: 'ERROR', code: 'not-sent' }]);
  });

  it('stays a yes while another of its keys is one', async () => {
    const { elb, hubspot } = await started({
      consent: { ...consent, analytics: true },
    });
    await elb('walker consent', { analytics: false });
    await elb(lead(JOHN));
    expect(hubspot.events()).toMatchObject([{ agreed: true }]);
  });

  it('says when HubSpot refuses a call', async () => {
    const { elb, window } = await started();
    window._hsq = {
      push: () => {
        throw new Error('refused');
      },
    };
    expect(reason(await elb(lead(JOHN)))).toMatchObject({ code: 'transport' });
  });

  it('tells the contact again after a new yes', async () => {
    const { elb, hubspot } = await started();
    await elb(lead(JOHN));
    await elb('walker consent', { marketing: false });
    await elb('walker consent', consent);
    await elb(lead(JOHN));
    expect(hubspot.events()).toMatchObject([
      { person: JOHN, visitor: 1 },
      { person: JOHN, visitor: 2, agreed: true },
    ]);
  });

  it.each(['the consent script', 'the analytics script'])(
    'sends nothing when the no comes before %s, and all after a new yes',
    async (script) => {
      const { elb, hubspot, lines, load, page } = await start();
      await elb('walker consent', consent);
      await elb(lead(JOHN));
      await load();
      if (script === 'the consent script') {
        await elb('walker consent', { marketing: false });
        hubspot.startConsent();
        page.fire('load', banner);
        expect(page.loaders()).toHaveLength(1);
        expect(lines).toEqual([]);
      } else {
        hubspot.startConsent();
        await elb('walker consent', { marketing: false });
      }
      await load();
      expect(hubspot.sent).toEqual([]);

      await elb('walker consent', consent);
      await load();
      expect(hubspot.sent.filter(({ agreed }) => !agreed)).toEqual([]);
    },
  );

  it('is told at the start when an event brought it along, and not taken back by another tool', async () => {
    const { elb, hubspot, load } = await start();
    await elb({ ...lead(JOHN), consent });
    await load();
    hubspot.startConsent();
    await load();
    await elb('walker consent', { analytics: false });
    await elb({ ...lead(JOHN), consent });
    expect(hubspot.events()).toMatchObject([
      { agreed: true },
      { agreed: true },
    ]);
  });

  it("leaves HubSpot's own setting alone without a consent key", async () => {
    const { elb, hubspot, lines, load, window } = await start({
      consent: undefined,
    });
    await elb(event('page view'));
    await load(['hs-analytics']);
    expect(hubspot.views()).toHaveLength(1);
    expect(lines).toEqual([]);
    expect(window._hsp).toBeUndefined();
    expect(window.disableHubSpotCookieBanner).toBeUndefined();
  });
});
