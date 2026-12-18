import type { Elb, Logger, WalkerOS } from '@walkeros/core';
import type { DestinationMatomo } from '.';
import { startFlow } from '@walkeros/collector';
import { createEvent, createMockLogger, getEvent, Level } from '@walkeros/core';
import { claimVendorAccount, getEnv } from '@walkeros/web-core';
import { mockScriptDocument } from '@walkeros/web-core/dev';
import { destinationMatomo } from '.';
import { MappingSchema, SettingsSchema } from './schemas';

interface LogEntry {
  level: Logger.Level;
  message: string;
}

interface Harness {
  elb: WalkerOS.Elb;
  paq: unknown[];
  logs: LogEntry[];
}

const siteId = '1';
const url = 'https://analytics.example.com/';

function createEnv(paq?: unknown[]): DestinationMatomo.Env {
  return {
    window: paq ? { _paq: paq } : {},
  };
}

/**
 * Registers the destination on a fresh collector. Link tracking is off unless
 * a test turns it on, so the recorded queue holds only the event commands.
 */
async function setup(
  config: DestinationMatomo.Config = {},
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
      ...destinationMatomo,
      env: createEnv(options.queue === false ? undefined : paq),
    },
    config: {
      ...config,
      settings: { siteId, url, enableLinkTracking: false, ...config.settings },
    },
  });

  return { elb, paq, logs };
}

/** The reason the one destination of a push failed with. */
function failure(result: Elb.PushResult) {
  return Object.values(result.failed ?? {})[0]?.reason;
}

/** Runs init directly on a fresh collector and returns what it pushed and loaded. */
async function runInit(config: DestinationMatomo.Config) {
  const { init } = destinationMatomo;
  if (!init) throw new Error('init missing');

  const paq: unknown[] = [];
  const page = mockScriptDocument();
  const env: DestinationMatomo.Env = { window: { _paq: paq }, document: page };
  const { collector } = await startFlow();
  const logger = createMockLogger();

  await init({
    id: 'matomo',
    config,
    env,
    logger,
    collector,
  });

  return {
    paq,
    scripts: page.querySelectorAll('script').map((script) => script.src),
    logger,
  };
}

function warnings(logs: LogEntry[], text: string): LogEntry[] {
  return logs.filter(
    (log) => log.level === Level.WARN && log.message.includes(text),
  );
}

describe('Destination Matomo', () => {
  const pageView = getEvent('page view');
  const title = 'walkerOS documentation';
  // A page view's referrer, set before each trackPageView
  const referrer = ['setReferrerUrl', 'https://www.walkeros.io/'];

  describe('push', () => {
    test('page view default pushes trackPageView with the title', async () => {
      const { elb, paq } = await setup();

      await elb(pageView);

      expect(paq).toEqual([referrer, ['trackPageView', title]]);
    });

    test('a page view sets its referrer and its source.url before trackPageView', async () => {
      const { elb, paq } = await setup();

      await elb(
        getEvent('page view', {
          source: {
            type: 'browser',
            url: 'https://www.example.com/docs/route',
          },
        }),
      );

      expect(paq).toEqual([
        ['setReferrerUrl', 'https://www.walkeros.io/'],
        ['setCustomUrl', 'https://www.example.com/docs/route'],
        ['trackPageView', title],
      ]);
    });

    test('page view rule with a goal keeps the page view', async () => {
      const { elb, paq } = await setup({
        mapping: { page: { view: { settings: { goalId: '1' } } } },
      });

      await elb(pageView);

      expect(paq).toEqual([
        referrer,
        ['trackPageView', title],
        ['trackGoal', '1', undefined],
      ]);
    });

    test('page view rule data replaces the title fallback', async () => {
      const { elb, paq } = await setup({
        mapping: { page: { view: { data: 'data.id' } } },
      });

      await elb(pageView);

      expect(paq).toEqual([referrer, ['trackPageView', '/docs/']]);
    });

    test('unmapped event pushes nothing and fails with missing-input', async () => {
      const { elb, paq, logs } = await setup();

      const result = await elb('foo bar');

      expect(paq).toEqual([]);
      expect(failure(result)).toMatchObject({
        code: 'missing-input',
        retryable: false,
      });
      expect(warnings(logs, 'foo bar')).toEqual([]);
    });

    test('implicit rule without a goal fails with missing-input', async () => {
      const { elb, paq } = await setup({
        mapping: {
          product: {
            add: { settings: { customDimensions: { '2': 'data.id' } } },
          },
        },
      });

      const result = await elb(getEvent('product add'));

      expect(paq).toEqual([]);
      expect(failure(result)).toMatchObject({ code: 'missing-input' });
    });

    test('a silent rule sends only its goal', async () => {
      const { elb, paq } = await setup({
        mapping: {
          page: { view: { silent: true, settings: { goalId: '1' } } },
        },
      });

      await elb(pageView);

      expect(paq).toEqual([['trackGoal', '1', undefined]]);
    });

    test('implicit rule with a goal sends only the goal', async () => {
      const { elb, paq, logs } = await setup({
        settings: { customDimensions: { '1': { value: 'docs' } } },
        mapping: {
          order: {
            complete: {
              settings: {
                goalId: '1',
                goalValue: 'data.value',
                customDimensions: { '2': 'data.id' },
              },
            },
          },
        },
      });

      await elb(getEvent('order complete'));

      expect(paq).toEqual([
        ['setCustomDimension', 1, 'docs'],
        ['setCustomDimension', 2, '0rd3r1d'],
        ['trackGoal', '1', 462],
        ['deleteCustomDimension', 2],
        ['setCustomDimension', 1, 'docs'],
      ]);
      expect(warnings(logs, 'skipped')).toEqual([]);
    });

    test.each([1, '1'])('goalId %j sends the goal', async (goalId) => {
      const { elb, paq } = await setup({
        mapping: { product: { add: { settings: { goalId } } } },
      });

      await elb(getEvent('product add'));

      expect(paq).toEqual([['trackGoal', goalId, undefined]]);
    });

    test('an invalid goalId sends the hit without the goal and one ERROR line per cause', async () => {
      const paq: unknown[] = [];
      const logs: LogEntry[] = [];
      // The default level: only ERROR lines reach the handler.
      const { elb } = await startFlow({
        logger: { handler: (level, message) => logs.push({ level, message }) },
        destinations: {
          matomo: {
            code: { ...destinationMatomo, env: createEnv(paq) },
            config: {
              settings: { siteId, url, enableLinkTracking: false },
              mapping: {
                promotion: {
                  visible: {
                    name: 'trackEvent',
                    data: {
                      set: [{ value: 'promotion' }, { value: 'visible' }],
                    },
                    settings: { goalId: 'goal_1' },
                  },
                },
              },
            },
          },
        },
      });

      const first = await elb(getEvent('promotion visible'));
      const second = await elb(getEvent('promotion visible'));

      expect(first.ok).toBe(true);
      expect(second.ok).toBe(true);
      expect(paq).toEqual([
        ['trackEvent', 'promotion', 'visible'],
        ['trackEvent', 'promotion', 'visible'],
      ]);
      // The second occurrence within the window is counted, not logged.
      const errors = logs.filter((log) => log.level === Level.ERROR);
      expect(errors).toHaveLength(1);
      expect(errors[0].message).toContain('goalId');
    });

    test('an implicit rule with only an invalid goal is unmapped', async () => {
      const { elb, paq } = await setup({
        mapping: { product: { add: { settings: { goalId: 'goal_1' } } } },
      });

      const result = await elb(getEvent('product add'));

      expect(paq).toEqual([]);
      expect(failure(result)).toMatchObject({ code: 'missing-input' });
    });

    test('explicit rule name passes through', async () => {
      const { elb, paq } = await setup({
        mapping: { user: { login: { name: 'setUserId', data: 'user.id' } } },
      });

      await elb(createEvent({ name: 'user login' }));

      expect(paq).toEqual([['setUserId', 'us3r']]);
    });

    test('events pushed in the same tick do not interleave', async () => {
      const { elb, paq } = await setup({
        settings: { customDimensions: { '1': { value: 'docs' } } },
        mapping: {
          page: {
            view: {
              settings: {
                goalId: '1',
                goalValue: 'data.domain',
                customDimensions: { '2': 'data.id' },
              },
            },
          },
        },
      });
      const group = (id: string) => [
        ['setCustomDimension', 1, 'docs'],
        ['setCustomDimension', 2, id],
        referrer,
        ['trackPageView', title],
        ['trackGoal', '1', 'www.example.com'],
        ['deleteCustomDimension', 2],
        ['setCustomDimension', 1, 'docs'],
      ];

      await Promise.all([
        elb(getEvent('page view', { data: { ...pageView.data, id: '/a/' } })),
        elb(getEvent('page view', { data: { ...pageView.data, id: '/b/' } })),
      ]);

      expect(paq).toEqual([...group('/a/'), ...group('/b/')]);
    });

    test('missing _paq fails with vendor-not-ready and pushes nothing', async () => {
      const { elb, paq } = await setup({ init: true }, { queue: false });

      const result = await elb(pageView);

      expect(paq).toEqual([]);
      expect(failure(result)).toMatchObject({
        code: 'vendor-not-ready',
        retryable: true,
      });
    });

    test('a consent revocation stops Matomo for a consent-gated destination, a grant resumes it', async () => {
      const { elb, paq } = await setup({ consent: { marketing: true } });

      await elb('walker consent', { marketing: true });
      await elb(pageView);
      await elb('walker consent', { marketing: false });

      expect(paq).toEqual([
        ['setConsentGiven'],
        referrer,
        ['trackPageView', title],
        ['forgetConsentGiven'],
      ]);
    });

    test('with disableCookies a consent grant keeps cookies off', async () => {
      const { elb, paq } = await setup({
        consent: { marketing: true },
        settings: { disableCookies: true },
      });

      await elb('walker consent', { marketing: true });

      expect(paq).toEqual([['disableCookies'], ['setConsentGiven', false]]);
    });
  });

  describe('custom dimensions', () => {
    test('destination dimensions are resolved per event', async () => {
      const { elb, paq } = await setup({
        settings: { customDimensions: { '1': 'data.id' } },
      });

      await elb(
        getEvent('page view', { data: { ...pageView.data, id: '/a/' } }),
      );
      await elb(
        getEvent('page view', { data: { ...pageView.data, id: '/b/' } }),
      );

      expect(paq).toEqual([
        ['setCustomDimension', 1, '/a/'],
        referrer,
        ['trackPageView', title],
        ['setCustomDimension', 1, '/b/'],
        referrer,
        ['trackPageView', title],
      ]);
    });

    test('rule dimensions are set around the hit, then the destination ones return', async () => {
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
        ['setCustomDimension', 1, '/docs/'],
        ['setCustomDimension', 2, 'www.example.com'],
        referrer,
        ['trackPageView', title],
        ['deleteCustomDimension', 2],
        ['setCustomDimension', 1, 'docs'],
      ]);
    });

    test('a rule dimension resolving to nothing deletes the destination value for the hit', async () => {
      const { elb, paq } = await setup({
        settings: { customDimensions: { '1': { value: 'docs' } } },
        mapping: {
          page: {
            view: { settings: { customDimensions: { '1': 'data.missing' } } },
          },
        },
      });

      await elb(pageView);

      expect(paq).toEqual([
        ['deleteCustomDimension', 1],
        referrer,
        ['trackPageView', title],
        ['setCustomDimension', 1, 'docs'],
      ]);
    });

    test('a flag hit gets the rule dimensions', async () => {
      const { elb, paq } = await setup({
        mapping: {
          search: {
            submit: {
              settings: {
                siteSearch: true,
                customDimensions: { '3': 'data.category' },
              },
              data: { set: ['data.term', 'data.category'] },
            },
          },
        },
      });

      await elb(
        createEvent({
          name: 'search submit',
          data: { term: 'shoes', category: 'products' },
        }),
      );

      expect(paq).toEqual([
        ['setCustomDimension', 3, 'products'],
        ['trackSiteSearch', 'shoes', 'products'],
        ['deleteCustomDimension', 3],
      ]);
    });

    test('sends dimension values past their type as mapped, with one WARN naming them', async () => {
      const { elb, paq, logs } = await setup({
        settings: {
          customDimensions: { '1': 'data.obj', '2': 'data.list' },
        },
      });

      await elb(
        getEvent('page view', {
          data: { ...pageView.data, obj: { a: 1 }, list: ['a', 'b'] },
        }),
      );

      expect(paq.slice(0, 2)).toEqual([
        ['setCustomDimension', 1, { a: 1 }],
        ['setCustomDimension', 2, ['a', 'b']],
      ]);
      expect(
        warnings(logs, 'Matomo sends mapped values past its documented types'),
      ).toHaveLength(1);
    });

    test('the goal is sent inside the dimension block', async () => {
      const { elb, paq } = await setup({
        mapping: {
          order: {
            complete: {
              name: 'trackEvent',
              data: { set: [{ value: 'order' }, { value: 'complete' }] },
              settings: {
                goalId: '1',
                goalValue: 'data.value',
                customDimensions: { '2': 'data.id' },
              },
            },
          },
        },
      });

      await elb(getEvent('order complete'));

      expect(paq).toEqual([
        ['setCustomDimension', 2, '0rd3r1d'],
        ['trackEvent', 'order', 'complete'],
        ['trackGoal', '1', 462],
        ['deleteCustomDimension', 2],
      ]);
    });
  });

  describe('init', () => {
    test('loadScript loads matomo.js and configures the tracker', async () => {
      const { paq, scripts } = await runInit({
        loadScript: true,
        settings: { siteId, url },
      });

      expect(scripts).toEqual(['https://analytics.example.com/matomo.js']);
      expect(paq).toEqual([
        ['setTrackerUrl', 'https://analytics.example.com/matomo.php'],
        ['setSiteId', siteId],
        ['enableLinkTracking'],
      ]);
    });

    test.each([
      ['siteId', { url }],
      ['url', { siteId }],
    ])('throws for missing %s with loadScript', async (name, settings) => {
      await expect(runInit({ loadScript: true, settings })).rejects.toThrow(
        `needs settings ${name}`,
      );
    });

    test.each([[{}], [{ siteId }], [{ url }]])(
      'does not require siteId or url without loadScript (%j)',
      async (settings) => {
        const { paq, scripts } = await runInit({ settings });

        expect(paq).toEqual([['enableLinkTracking']]);
        expect(scripts).toEqual([]);
      },
    );

    test.each([
      'https://analytics.example.com',
      'https://analytics.example.com//',
    ])('normalizes %s to one trailing slash', async (baseUrl) => {
      const { paq } = await runInit({
        loadScript: true,
        settings: { siteId, url: baseUrl, enableLinkTracking: false },
      });

      expect(paq).toEqual([
        ['setTrackerUrl', 'https://analytics.example.com/matomo.php'],
        ['setSiteId', siteId],
      ]);
    });

    test('pushes no custom dimensions', async () => {
      const { paq } = await runInit({
        settings: {
          enableLinkTracking: false,
          customDimensions: { '1': 'data.id' },
        },
      });

      expect(paq).toEqual([]);
    });

    test('disableBrowserFeatureDetection is pushed before enableLinkTracking', async () => {
      const { paq } = await runInit({
        settings: { disableBrowserFeatureDetection: true },
      });

      expect(paq).toEqual([
        ['disableBrowserFeatureDetection'],
        ['enableLinkTracking'],
      ]);
    });

    test.each<[string, DestinationMatomo.Settings]>([
      ['siteId', { siteId }],
      ['url', { url }],
    ])(
      'without loadScript settings.%s writes one WARN',
      async (key, settings) => {
        const { logger } = await runInit({ settings });

        expect(logger.warn.mock.calls).toEqual([
          [`Matomo settings.${key} has no effect without loadScript`],
        ]);
      },
    );

    test('disableCookies and enableHeartBeatTimer configure the tracker', async () => {
      const { paq } = await runInit({
        settings: { disableCookies: true, enableHeartBeatTimer: 30 },
      });

      expect(paq).toEqual([
        ['disableCookies'],
        ['enableLinkTracking'],
        ['enableHeartBeatTimer', 30],
      ]);
    });
  });

  describe('one setup per page', () => {
    const first = `https://analytics.example.com/matomo.php 1`;

    /** A Matomo destination with its own queue, loading matomo.js on `page`. */
    function onPage(
      page: DestinationMatomo.Env['document'],
      paq: unknown[],
      settings: DestinationMatomo.Settings,
    ) {
      return {
        code: {
          ...destinationMatomo,
          env: { window: { _paq: paq }, document: page },
        },
        config: { loadScript: true, settings },
      };
    }

    async function twoOnOnePage(second: DestinationMatomo.Settings) {
      const page = mockScriptDocument();
      const queues: Record<'first' | 'second', unknown[]> = {
        first: [],
        second: [],
      };
      const { elb } = await startFlow({
        destinations: {
          first: onPage(page, queues.first, { siteId, url }),
          second: onPage(page, queues.second, second),
        },
      });
      return { result: await elb(pageView), queues };
    }

    test.each<[string, DestinationMatomo.Settings, string]>([
      [
        'another site',
        { siteId: '2', url },
        `_paq already runs on this page for ${first}, not https://analytics.example.com/matomo.php 2`,
      ],
      [
        'another instance',
        { siteId, url: 'https://other.example.com/' },
        `_paq already runs on this page for ${first}, not https://other.example.com/matomo.php 1`,
      ],
      [
        'other tracker options',
        { siteId, url, disableCookies: true },
        `_paq already runs on this page for ${first} with other options`,
      ],
    ])(
      'fails a second destination with %s with config, and the first keeps delivering',
      async (_name, settings, message) => {
        const { result, queues } = await twoOnOnePage(settings);

        expect(Object.keys(result.done ?? {})).toEqual(['first']);
        expect(result.failed?.second?.reason).toMatchObject({
          code: 'config',
          message,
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
        destinations: { first: onPage(page, paq, { siteId, url }) },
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
        siteId,
        url: 'https://analytics.example.com',
      });

      expect(Object.keys(result.done ?? {})).toEqual(['first', 'second']);
      expect(queues.second).toContainEqual(['trackPageView', title]);
    });
  });

  describe('schemas', () => {
    test('settings require neither siteId nor url', () => {
      expect(SettingsSchema.safeParse({}).success).toBe(true);
    });

    test('goalValue and custom dimensions accept any Mapping Value', () => {
      expect(
        SettingsSchema.safeParse({
          customDimensions: { '1': { value: 'docs' } },
        }).success,
      ).toBe(true);
      expect(
        MappingSchema.safeParse({
          goalValue: { key: 'data.value' },
          customDimensions: { '2': { map: { size: 'data.size' } } },
        }).success,
      ).toBe(true);
    });

    test.each<[unknown, boolean]>([
      ['', false],
      ['goal_1', false],
      ['01', false],
      [0, false],
      [1.5, false],
      ['1', true],
      [1, true],
    ])('goalId %j is valid: %s', (goalId, valid) => {
      expect(MappingSchema.safeParse({ goalId }).success).toBe(valid);
    });

    test('custom dimension keys are bare numeric ids', () => {
      expect(
        MappingSchema.safeParse({ customDimensions: { dimension1: 'data.id' } })
          .success,
      ).toBe(false);
    });
  });
});
