import type { Elb, Logger, WalkerOS } from '@walkeros/core';
import type { DestinationPiwikPro } from '.';
import { startFlow } from '@walkeros/collector';
import {
  createEvent,
  createMockLogger,
  getEvent,
  isObject,
  Level,
} from '@walkeros/core';
import { claimVendorAccount, getEnv } from '@walkeros/web-core';
import { mockScriptDocument } from '@walkeros/web-core/dev';
import { destinationPiwikPro } from '.';
import { hints } from './hints';
import { MappingSchema, SettingsSchema, settings } from './schemas';

interface LogEntry {
  level: Logger.Level;
  message: string;
}

interface Harness {
  elb: WalkerOS.Elb;
  paq: unknown[];
  logs: LogEntry[];
}

const appId = 'XXX-XXX-XXX-XXX-XXX';
const url = 'https://your_account_name.piwik.pro/';

// Anonymous runs without tracker cookies and device reads; identification
// turns them back on.
const toAnonymous = [
  ['disableCookies'],
  ['deleteCookies'],
  ['setUserIsAnonymous', true],
  ['setSessionIdStrictPrivacyMode', true],
];
const toIdentified = [
  ['enableCookies'],
  ['setSessionIdStrictPrivacyMode', false],
  ['deanonymizeUser'],
];

function createEnv(paq?: unknown[]): DestinationPiwikPro.Env {
  return {
    window: paq ? { _paq: paq } : {},
  };
}

/**
 * Registers the destination on a fresh collector. Link tracking is off unless
 * a test turns it on, so the recorded queue holds only the event commands.
 */
async function setup(
  config: DestinationPiwikPro.Config = {},
  options: { queue?: boolean } = {},
): Promise<Harness> {
  const paq: unknown[] = [];
  const logs: LogEntry[] = [];
  const handler: Logger.Handler = (level, message) => {
    logs.push({ level, message });
  };

  const { elb } = await startFlow({ logger: { level: 'DEBUG', handler } });
  await elb('walker destination', {
    code: {
      ...destinationPiwikPro,
      env: createEnv(options.queue === false ? undefined : paq),
    },
    config: {
      ...config,
      settings: { appId, url, linkTracking: false, ...config.settings },
    },
  });

  return { elb, paq, logs };
}

/** Runs init directly on a fresh collector and returns what it pushed and loaded. */
async function runInit(
  config: DestinationPiwikPro.Config,
  consent?: WalkerOS.Consent,
) {
  const { init } = destinationPiwikPro;
  if (!init) throw new Error('init missing');

  const paq: unknown[] = [];
  const page = mockScriptDocument();
  const env: DestinationPiwikPro.Env = {
    window: { _paq: paq },
    document: page,
  };
  const { collector, elb } = await startFlow();
  if (consent) await elb('walker consent', consent);

  await init({
    id: 'piwikpro',
    config,
    env,
    logger: createMockLogger(),
    collector,
  });

  return {
    paq,
    scripts: page.querySelectorAll('script').map((script) => script.src),
  };
}

/** The reason the one destination of a push failed with. */
function failure(result: Elb.PushResult) {
  return Object.values(result.failed ?? {})[0]?.reason;
}

function warnings(logs: LogEntry[], text: string): LogEntry[] {
  return logs.filter(
    (log) => log.level === Level.WARN && log.message.includes(text),
  );
}

describe('Destination PiwikPro', () => {
  const pageView = getEvent('page view');
  const title = 'walkerOS documentation';

  describe('push', () => {
    test('page view rule data replaces the title fallback (W7)', async () => {
      const { elb, paq } = await setup({
        mapping: { page: { view: { data: 'data.id' } } },
      });

      await elb(pageView);

      expect(paq).toEqual([['trackPageView', '/docs/']]);
    });

    test('unmapped event pushes nothing and fails with missing-input (W2)', async () => {
      const { elb, paq, logs } = await setup();

      const result = await elb('foo bar');

      expect(paq).toEqual([]);
      expect(failure(result)).toMatchObject({
        code: 'missing-input',
        retryable: false,
      });
      expect(warnings(logs, 'foo bar')).toEqual([]);
    });

    test('an implicit rule with a goal sends only the goal', async () => {
      const { elb, paq } = await setup({
        settings: { linkTracking: true, identified: { marketing: true } },
        mapping: {
          order: {
            complete: {
              settings: {
                goalId: 'g1',
                goalValue: 'data.value',
                customDimensions: { '1': 'data.id' },
              },
            },
          },
        },
      });

      await elb(getEvent('order complete'));

      expect(paq).toEqual([
        ...toAnonymous,
        ['trackGoal', 'g1', 462, { dimension1: '0rd3r1d' }],
        ['enableLinkTracking'],
      ]);
    });

    test('an implicit rule without a goal is still unmapped', async () => {
      const { elb, paq } = await setup({
        mapping: {
          order: {
            complete: { settings: { customDimensions: { '1': 'data.id' } } },
          },
        },
      });

      const result = await elb(getEvent('order complete'));

      expect(paq).toEqual([]);
      expect(failure(result)).toMatchObject({ code: 'missing-input' });
    });

    test('explicit rule name passes through as a state setter', async () => {
      const { elb, paq } = await setup({
        mapping: { user: { login: { name: 'setUserId', data: 'user.id' } } },
      });

      await elb(createEvent({ name: 'user login' }));

      expect(paq).toEqual([['setUserId', 'us3r']]);
    });

    test('silent rule pushes only the goal', async () => {
      const { elb, paq } = await setup({
        mapping: {
          page: { view: { silent: true, settings: { goalId: 'g1' } } },
        },
      });

      await elb(pageView);

      expect(paq).toEqual([['trackGoal', 'g1']]);
    });

    test('events pushed in the same tick do not interleave', async () => {
      const { elb, paq } = await setup({
        settings: { customDimensions: { '1': { value: 'docs' } } },
        mapping: {
          page: {
            view: {
              settings: {
                goalId: 'g1',
                goalValue: 'data.domain',
                customDimensions: { '2': 'data.id' },
              },
            },
          },
        },
      });
      const group = (id: string) => [
        ['setCustomDimensionValue', 1, 'docs'],
        ['setCustomDimensionValue', 2, id],
        ['trackPageView', title],
        ['deleteCustomDimension', 2],
        ['setCustomDimensionValue', 1, 'docs'],
        [
          'trackGoal',
          'g1',
          'www.example.com',
          { dimension1: 'docs', dimension2: encodeURIComponent(id) },
        ],
      ];

      await Promise.all([
        elb(getEvent('page view', { data: { ...pageView.data, id: '/a/' } })),
        elb(getEvent('page view', { data: { ...pageView.data, id: '/b/' } })),
      ]);

      expect(paq).toEqual([...group('/a/'), ...group('/b/')]);
    });

    test('silent rule without a goal sends nothing', async () => {
      const { elb, paq, logs } = await setup({
        mapping: { page: { view: { silent: true } } },
      });

      expect((await elb(pageView)).ok).toBe(true);

      expect(paq).toEqual([]);
      expect(warnings(logs, 'page view')).toEqual([]);
    });

    test('missing _paq fails with vendor-not-ready and pushes nothing (W13)', async () => {
      const { elb, paq } = await setup({ init: true }, { queue: false });

      const result = await elb(pageView);

      expect(paq).toEqual([]);
      expect(failure(result)).toMatchObject({
        code: 'vendor-not-ready',
        retryable: true,
      });
    });

    test('a consent revocation turns off link tracking for a consent-gated destination, the next hit turns it on', async () => {
      const { elb, paq } = await setup({
        consent: { marketing: true },
        settings: { linkTracking: true },
      });

      await elb('walker consent', { marketing: true });
      await elb(pageView);
      await elb('walker consent', { marketing: false });
      await elb('walker consent', { marketing: true });
      await elb(pageView);

      expect(paq).toEqual([
        ['trackPageView', title],
        ['enableLinkTracking'],
        ['disableLinkTracking'],
        ...toAnonymous,
        ...toIdentified,
        ['trackPageView', title],
        ['enableLinkTracking'],
      ]);
    });

    test('revocation drops cookies, a grant restores them', async () => {
      const { elb, paq } = await setup({ consent: { marketing: true } });

      await elb('walker consent', { marketing: true });
      await elb(pageView);
      await elb('walker consent', { marketing: false });
      await elb('walker consent', { marketing: true });
      await elb(pageView);

      expect(paq).toEqual([
        ['trackPageView', title],
        ['disableLinkTracking'],
        ...toAnonymous,
        ...toIdentified,
        ['trackPageView', title],
      ]);
    });
  });

  describe('custom dimensions (W5)', () => {
    const promotion = getEvent('promotion visible');

    test('trackEvent gets the encoded object as its fifth argument', async () => {
      const { elb, paq } = await setup({
        settings: { customDimensions: { '1': 'data.name' } },
        mapping: {
          promotion: {
            visible: {
              name: 'trackEvent',
              data: { set: [{ value: 'promotion' }, { value: 'visible' }] },
            },
          },
        },
      });

      await elb(promotion);

      expect(paq).toEqual([
        [
          'trackEvent',
          'promotion',
          'visible',
          undefined,
          undefined,
          { dimension1: 'Setting%20up%20tracking%20easily' },
        ],
      ]);
    });

    test('trackPageView is wrapped by set and restore commands', async () => {
      const { elb, paq } = await setup({
        settings: { customDimensions: { '1': { value: 'docs' } } },
        mapping: {
          page: {
            view: {
              settings: {
                customDimensions: { '1': 'data.id', '2': 'data.domain' },
              },
            },
          },
        },
      });

      await elb(pageView);

      expect(paq).toEqual([
        ['setCustomDimensionValue', 1, '/docs/'],
        ['setCustomDimensionValue', 2, 'www.example.com'],
        ['trackPageView', title],
        ['deleteCustomDimension', 2],
        ['setCustomDimensionValue', 1, 'docs'],
      ]);
    });

    test('the goal gets destination and rule dimensions as its argument', async () => {
      const { elb, paq } = await setup({
        settings: { customDimensions: { '1': { value: 'docs' } } },
        mapping: {
          page: {
            view: {
              silent: true,
              settings: {
                goalId: 'g1',
                customDimensions: { '2': 'data.domain' },
              },
            },
          },
        },
      });

      await elb(pageView);

      expect(paq).toEqual([
        [
          'trackGoal',
          'g1',
          undefined,
          { dimension1: 'docs', dimension2: 'www.example.com' },
        ],
      ]);
    });

    test.each([
      ['dropped when nothing is left', { foo: { value: 'bar' } }, []],
      [
        'filtered and stringified',
        { foo: { value: 'bar' }, dimension2: 'data.price' },
        [{ dimension2: '420' }],
      ],
    ])(
      'a mapping-provided argument without settings dimensions is %s',
      async (_name, map, dimensions) => {
        const { elb, paq } = await setup({
          mapping: {
            product: {
              add: {
                name: 'trackEvent',
                data: {
                  set: ['entity', 'action', 'data.name', 'data.price', { map }],
                },
              },
            },
          },
        });

        await elb(getEvent('product add'));

        expect(paq).toEqual([
          [
            'trackEvent',
            'product',
            'add',
            'Everyday Ruck Snack',
            420,
            ...dimensions,
          ],
        ]);
      },
    );

    test('a state setter gets no dimension commands', async () => {
      const { elb, paq } = await setup({
        settings: { customDimensions: { '1': { value: 'docs' } } },
        mapping: {
          user: {
            login: {
              name: 'setUserId',
              data: 'user.id',
              settings: { customDimensions: { '2': 'user.id' } },
            },
          },
        },
      });

      await elb(createEvent({ name: 'user login' }));

      expect(paq).toEqual([['setUserId', 'us3r']]);
    });
  });

  describe('identified', () => {
    test('false switches to anonymous at init only', async () => {
      const { elb, paq } = await setup({ settings: { identified: false } });

      await elb(pageView);
      await elb(pageView);

      expect(paq).toEqual([
        ...toAnonymous,
        ['trackPageView', title],
        ['trackPageView', title],
      ]);
    });

    test('a consent object follows the consent state', async () => {
      const { elb, paq } = await setup({
        settings: { identified: { marketing: true } },
      });

      await elb(pageView);
      await elb(pageView);
      await elb('walker consent', { marketing: true });
      await elb(pageView);

      expect(paq).toEqual([
        ...toAnonymous,
        ['trackPageView', title],
        ['trackPageView', title],
        ...toIdentified,
        ['trackPageView', title],
      ]);
    });

    test('revoked identification turns anonymous at once', async () => {
      const { elb, paq } = await setup({
        settings: { identified: { marketing: true }, linkTracking: true },
      });

      await elb(pageView);
      await elb('walker consent', { marketing: true });
      await elb(pageView);
      await elb('walker consent', { marketing: false });

      expect(paq).toEqual([
        ...toAnonymous,
        ['trackPageView', title],
        ['enableLinkTracking'],
        ...toIdentified,
        ['trackPageView', title],
        ...toAnonymous,
      ]);
    });

    test('an identified grant changes nothing while config.consent is denied', async () => {
      const { elb, paq } = await setup({
        consent: { analytics: true },
        settings: { identified: { marketing: true } },
      });

      await elb('walker consent', { analytics: true });
      await elb(pageView);
      await elb('walker consent', { analytics: false });
      await elb('walker consent', { marketing: true });

      expect(paq).toEqual([
        ...toAnonymous,
        ['trackPageView', title],
        ['disableLinkTracking'],
      ]);
    });

    test('a consent update the tracker did not take is pushed again on the next delivery', async () => {
      const paq: unknown[] = [];
      let fails = false;
      const push = paq.push.bind(paq);
      paq.push = (...commands) => {
        if (fails) throw new Error('tracker error');
        return push(...commands);
      };
      const { elb } = await startFlow({
        logger: { handler: () => undefined },
        destinations: {
          piwikpro: {
            code: { ...destinationPiwikPro, env: createEnv(paq) },
            config: {
              settings: {
                identified: { marketing: true },
                linkTracking: false,
              },
            },
          },
        },
      });
      await elb('walker consent', { marketing: true });
      await elb(pageView);

      paq.length = 0;
      fails = true;
      await elb('walker consent', { marketing: false });
      fails = false;
      await elb('walker consent', { marketing: false });
      await elb(pageView);

      expect([...paq]).toEqual([...toAnonymous, ['trackPageView', title]]);
    });

    test("the hint's require keeps the cookies of a visitor whose grant is on its way", async () => {
      const code = hints['identified-consent'].code?.[0]?.code ?? '';
      const config: DestinationPiwikPro.Config = JSON.parse(code);
      const { elb, paq } = await setup({
        require: config.require,
        settings: { identified: { marketing: true } },
      });

      await elb(pageView);
      await elb('walker consent', { marketing: true });

      expect(paq).toEqual([['trackPageView', title]]);
    });

    test('the transition precedes the dimension commands', async () => {
      const { elb, paq } = await setup({
        settings: { identified: { marketing: true } },
        mapping: {
          page: {
            view: { settings: { customDimensions: { '1': 'data.id' } } },
          },
        },
      });

      await elb(pageView);

      expect(paq).toEqual([
        ...toAnonymous,
        ['setCustomDimensionValue', 1, '/docs/'],
        ['trackPageView', title],
        ['deleteCustomDimension', 1],
      ]);
    });
  });

  describe('init', () => {
    test.each([
      ['appId', { url }],
      ['url', { appId }],
    ])('throws for missing %s with loadScript', async (name, settings) => {
      await expect(runInit({ loadScript: true, settings })).rejects.toThrow(
        `needs settings ${name}`,
      );
    });

    test.each([[{}], [{ appId }], [{ url }]])(
      'does not require appId or url without loadScript (%j)',
      async (settings) => {
        const { paq, scripts } = await runInit({ settings });

        expect(paq).toEqual([]);
        expect(scripts).toEqual([]);
      },
    );

    test('sessionIdStrictPrivacyMode turns strict mode on', async () => {
      const { paq } = await runInit({
        settings: { sessionIdStrictPrivacyMode: true },
      });

      expect(paq).toEqual([['setSessionIdStrictPrivacyMode', true]]);
    });

    test('sessionIdStrictPrivacyMode stays on through identification and revocation', async () => {
      const { elb, paq } = await setup({
        settings: {
          identified: { marketing: true },
          sessionIdStrictPrivacyMode: true,
        },
      });

      await elb(pageView);
      await elb('walker consent', { marketing: true });
      await elb(pageView);

      expect(paq).not.toContainEqual(['setSessionIdStrictPrivacyMode', false]);
    });

    test.each<[string, DestinationPiwikPro.Settings]>([
      ['appId', { url: undefined }],
      ['url', { appId: undefined }],
    ])('warns that settings.%s needs loadScript', async (key, settings) => {
      const { elb, logs } = await setup({ settings });

      await elb(pageView);
      await elb(pageView);

      expect(warnings(logs, 'Piwik PRO settings')).toEqual([
        {
          level: Level.WARN,
          message: `Piwik PRO settings.${key} has no effect without loadScript`,
        },
      ]);
    });

    test('normalizes the url to one trailing slash (W9)', async () => {
      const { paq, scripts } = await runInit({
        loadScript: true,
        settings: { appId, url: 'https://acc.piwik.pro' },
      });

      expect(scripts).toEqual(['https://acc.piwik.pro/ppms.js']);
      expect(paq).toEqual([
        ['setTrackerUrl', 'https://acc.piwik.pro/ppms.php'],
        ['setSiteId', appId],
      ]);
    });

    test.each<[string, WalkerOS.Consent | undefined, unknown[]]>([
      ['not granted', undefined, toAnonymous],
      ['granted', { marketing: true }, []],
    ])(
      'resolves a consent-object identified against the collector consent (%s)',
      async (_name, consent, expected) => {
        const { paq } = await runInit(
          { settings: { identified: { marketing: true } } },
          consent,
        );

        expect(paq).toEqual(expected);
      },
    );

    test('pushes no enableLinkTracking (W11)', async () => {
      const { paq } = await runInit({ settings: { appId, url } });

      expect(paq).not.toContainEqual(['enableLinkTracking']);
    });
  });

  describe('one setup per page', () => {
    const first = `${url} ${appId}`;

    /** A Piwik PRO destination with its own queue, loading ppms.js on `page`. */
    function onPage(
      page: DestinationPiwikPro.Env['document'],
      paq: unknown[],
      settings: DestinationPiwikPro.Settings,
    ) {
      return {
        code: {
          ...destinationPiwikPro,
          env: { window: { _paq: paq }, document: page },
        },
        config: { loadScript: true, settings },
      };
    }

    async function twoOnOnePage(second: DestinationPiwikPro.Settings) {
      const page = mockScriptDocument();
      const queues: Record<'first' | 'second', unknown[]> = {
        first: [],
        second: [],
      };
      const { elb } = await startFlow({
        destinations: {
          first: onPage(page, queues.first, { appId, url }),
          second: onPage(page, queues.second, second),
        },
      });
      return { result: await elb(pageView), queues };
    }

    test.each<[string, DestinationPiwikPro.Settings, string]>([
      [
        'another site',
        { appId: 'YYY-YYY-YYY-YYY-YYY', url },
        `${url} YYY-YYY-YYY-YYY-YYY`,
      ],
      [
        'another account',
        { appId, url: 'https://other_account.piwik.pro/' },
        `https://other_account.piwik.pro/ ${appId}`,
      ],
    ])(
      'fails a second destination with %s with config, and the first keeps delivering',
      async (_name, settings, second) => {
        const { result, queues } = await twoOnOnePage(settings);

        expect(Object.keys(result.done ?? {})).toEqual(['first']);
        expect(result.failed?.second?.reason).toMatchObject({
          code: 'config',
          message: `_paq already runs on this page for ${first}, not ${second}`,
        });
        expect(queues.first).toContainEqual(['trackPageView', title]);
        expect(queues.second).toEqual([]);
      },
    );

    test("fails when another setup already claimed the page's _paq", async () => {
      const page = mockScriptDocument();
      claimVendorAccount(
        '_paq',
        'other setup',
        getEnv({ document: page }).document,
      );
      const paq: unknown[] = [];
      const { elb } = await startFlow({
        destinations: { first: onPage(page, paq, { appId, url }) },
      });

      const result = await elb(pageView);

      expect(result.failed?.first?.reason).toMatchObject({
        code: 'config',
        message: `_paq already runs on this page for other setup, not ${first}`,
      });
      expect(paq).toEqual([]);
    });

    test('runs a second destination with the same setup', async () => {
      const { result, queues } = await twoOnOnePage({
        appId,
        url: 'https://your_account_name.piwik.pro',
      });

      expect(Object.keys(result.done ?? {})).toEqual(['first', 'second']);
      expect(queues.second).toContainEqual(['trackPageView', title]);
    });
  });

  describe('link tracking (W11)', () => {
    test('follows the first hit once', async () => {
      const { elb, paq } = await setup({ settings: { linkTracking: true } });

      await elb(pageView);
      await elb(pageView);

      expect(paq).toEqual([
        ['trackPageView', title],
        ['enableLinkTracking'],
        ['trackPageView', title],
      ]);
    });

    test('is on by default', async () => {
      const { elb, paq } = await setup({
        settings: { linkTracking: undefined },
      });

      await elb(pageView);

      expect(paq).toEqual([['trackPageView', title], ['enableLinkTracking']]);
    });

    test('a state setter is not a hit', async () => {
      const { elb, paq } = await setup({
        settings: { linkTracking: true },
        mapping: { user: { login: { name: 'setUserId', data: 'user.id' } } },
      });

      await elb(createEvent({ name: 'user login' }));
      await elb(pageView);

      expect(paq).toEqual([
        ['setUserId', 'us3r'],
        ['trackPageView', title],
        ['enableLinkTracking'],
      ]);
    });

    test('follows a goal when the method hit is silent', async () => {
      const { elb, paq } = await setup({
        settings: { linkTracking: true },
        mapping: {
          page: { view: { silent: true, settings: { goalId: 'g1' } } },
        },
      });

      await elb(pageView);

      expect(paq).toEqual([['trackGoal', 'g1'], ['enableLinkTracking']]);
    });

    test('linkTracking false never pushes it', async () => {
      const { elb, paq } = await setup();

      await elb(pageView);
      await elb(pageView);

      expect(paq).not.toContainEqual(['enableLinkTracking']);
    });
  });

  describe('schemas', () => {
    test('linkTracking defaults to true (W4)', () => {
      expect(SettingsSchema.parse({}).linkTracking).toBe(true);
    });

    test('mapping accepts any core Mapping Value', () => {
      expect(MappingSchema.safeParse({ goalValue: 10 }).success).toBe(true);
      expect(
        MappingSchema.safeParse({
          goalValue: { map: { total: 'data.value' } },
          customDimensions: { '1': { map: { size: 'data.size' } } },
        }).success,
      ).toBe(true);
    });

    test('identified texts say one config.consent state lets events pass', () => {
      const properties = settings.properties;
      const identified =
        isObject(properties) && isObject(properties.identified)
          ? properties.identified.description
          : undefined;

      for (const text of [identified, hints['identified-consent'].text]) {
        expect(text).toMatch(/only one/);
        expect(text).not.toMatch(/never reach/);
      }
    });

    test('mapping accepts a rule without goalId (W8)', () => {
      expect(MappingSchema.safeParse({}).success).toBe(true);
      expect(
        MappingSchema.safeParse({ goalId: 7, goalValue: 'data.value' }).success,
      ).toBe(true);
    });
  });
});
