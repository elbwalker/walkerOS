import type { Logger, WalkerOS, Mapping } from '@walkeros/core';
import type { DestinationSnowplow } from '.';
import type { DestinationWeb } from '@walkeros/web-core';
import { startFlow } from '@walkeros/collector';
import {
  createEvent,
  getEvent,
  isObject,
  Level,
  mockEnv,
} from '@walkeros/core';
import { mockScriptDocument } from '@walkeros/web-core/dev';
import {
  clearUserData,
  destinationSnowplow,
  enableAnonymousTracking,
  disableAnonymousTracking,
  SCHEMAS,
  WEB_SCHEMAS,
  MEDIA_SCHEMAS,
  MEDIA_ACTIONS,
} from '.';
import { examples } from './dev';
import { DEFAULT_SCRIPT_URL } from './setup';

// Step example `.mapping` is typed as `unknown` (it can be any rule shape).
// Narrow to the destination's Rule type for use in `mappingConfig`.
type SnowplowRule = Mapping.Rule<DestinationSnowplow.Mapping>;

const asRule = (m: unknown): SnowplowRule => m as SnowplowRule;

// Deliberately widen a value the compiler rejects in this slot. Used ONLY to
// (a) feed malformed config into runtime-guard tests (missing/invalid fields)
// and (b) stand in for opaque third-party SDK types (BrowserPlugin) whose full
// shape is irrelevant to the assertion. Not for ordinary test-setup mismatches.
const unsafeFixture = <T>(value: unknown): T => value as T;

// An sp.js command without its tracker name, which these tests do not pin
const methodOf = (method: unknown) => String(method).split(':')[0];

const mappingConfig = {
  page: { view: asRule(examples.step.pageView.mapping) },
  product: {
    view: asRule(examples.step.productView.mapping),
    add: asRule(examples.step.addToCart.mapping),
  },
  order: { complete: asRule(examples.step.transaction.mapping) },
  promotion: { view: asRule(examples.step.promoView.mapping) },
};

describe('destination snowplow', () => {
  let elb: WalkerOS.Elb;
  let destination: DestinationSnowplow.Destination;

  let calls: Array<{ path: string[]; args: unknown[] }>;
  let testEnv: DestinationWeb.Env;

  beforeEach(async () => {
    destination = jest.requireActual('.').default;

    jest.clearAllMocks();
    calls = [];

    // Create test environment with call interceptor
    testEnv = mockEnv(examples.env.push, (path, args) => {
      const [method, ...rest] = args;
      calls.push({
        path,
        args:
          path.join('.') === 'window.snowplow'
            ? [methodOf(method), ...rest]
            : args,
      });
    });

    ({ elb } = await startFlow());
  });

  test('init creates tracker', async () => {
    // Use testEnv (which is already set up with mockEnv and call tracking)
    const destinationWithEnv = {
      ...destination,
      env: testEnv as DestinationSnowplow.Env,
    };
    elb('walker destination', {
      code: destinationWithEnv,
      config: {
        id: 'snowplow',
        settings: {
          collectorUrl: 'https://collector.example.com',
          appId: 'test-app',
        },
      },
    });

    await elb(getEvent());

    // After init, snowplow should have been called with 'newTracker'
    const initCall = calls.find(
      (c) =>
        c.path.join('.') === 'window.snowplow' && c.args[0] === 'newTracker',
    );
    expect(initCall).toBeDefined();
    expect(initCall?.args[1]).toBe('snowplow'); // the destination id
    expect(initCall?.args[2]).toBe('https://collector.example.com'); // collectorUrl
  });

  test('init passes tracker configuration options', async () => {
    const destinationWithEnv = {
      ...destination,
      env: testEnv as DestinationSnowplow.Env,
    };
    elb('walker destination', {
      code: destinationWithEnv,
      config: {
        settings: {
          collectorUrl: 'https://collector.example.com',
          appId: 'test-app',
          discoverRootDomain: true,
          cookieSameSite: 'Lax',
          appVersion: '1.0.0',
          contexts: {
            webPage: true,
            session: true,
          },
        },
      },
    });

    await elb(getEvent());

    const initCall = calls.find(
      (c) =>
        c.path.join('.') === 'window.snowplow' && c.args[0] === 'newTracker',
    );
    expect(initCall).toBeDefined();
    expect(initCall?.args[3]).toMatchObject({
      appId: 'test-app',
      discoverRootDomain: true,
      cookieSameSite: 'Lax',
      appVersion: '1.0.0',
      contexts: {
        webPage: true,
        session: true,
      },
    });
  });

  test('init handles missing collector URL', async () => {
    const consoleErrorSpy = jest.spyOn(console, 'error').mockImplementation();

    const destinationWithEnv = {
      ...destination,
      env: testEnv as DestinationSnowplow.Env,
    };
    elb('walker destination', {
      code: destinationWithEnv,
      config: {
        settings: {}, // No collectorUrl
      },
    });

    await elb(getEvent());

    // init throws a StepError; the collector writes the one line
    expect(consoleErrorSpy).toHaveBeenCalledTimes(1);
    expect(consoleErrorSpy).toHaveBeenCalledWith(
      'ERROR',
      expect.stringContaining('destination init failed'),
      expect.objectContaining({
        type: 'snowplow',
        error: 'Snowplow needs settings.collectorUrl',
      }),
    );
    consoleErrorSpy.mockRestore();
  });

  describe('loadScript with scriptUrl', () => {
    // loadVendor injects into the page's document, once per src
    const scriptSrcs = () =>
      Array.from(document.querySelectorAll('script[data-walkeros-vendor]')).map(
        (script) => script.getAttribute('src'),
      );

    const scriptEnv: DestinationSnowplow.Env = {
      window: {
        snowplow: Object.assign(() => {}, { q: [] }),
      },
    };

    test('uses custom scriptUrl when provided', async () => {
      const customScriptUrl =
        'https://cdn.jsdelivr.net/npm/@snowplow/javascript-tracker@3.24.0/dist/sp.js';

      const destinationWithEnv = {
        ...destination,
        env: scriptEnv,
      };
      elb('walker destination', {
        code: destinationWithEnv,
        config: {
          loadScript: true,
          settings: {
            collectorUrl: 'https://collector.example.com',
            scriptUrl: customScriptUrl,
          },
        },
      });

      await elb(getEvent());

      expect(scriptSrcs()).toContain(customScriptUrl);
    });

    test('uses default CDN URL when scriptUrl not provided', async () => {
      const destinationWithEnv = {
        ...destination,
        env: scriptEnv,
      };
      elb('walker destination', {
        code: destinationWithEnv,
        config: {
          loadScript: true,
          settings: {
            collectorUrl: 'https://collector.example.com',
          },
        },
      });

      await elb(getEvent());

      expect(scriptSrcs()).toContain(DEFAULT_SCRIPT_URL);
    });
  });

  test('event without mapping is skipped', async () => {
    // Test that events without mapping configuration are silently skipped
    const event = createEvent({ name: 'custom unmapped' });

    const destinationWithEnv = {
      ...destination,
      env: testEnv as DestinationSnowplow.Env,
    };
    elb('walker destination', {
      code: destinationWithEnv,
      config: {
        settings: {
          collectorUrl: 'https://collector.example.com',
        },
        mapping: mappingConfig,
      },
    });

    await elb(event);

    // Should only have newTracker call, no event tracking
    expect(calls).toHaveLength(1);
    expect(calls[0].args[0]).toBe('newTracker');
  });

  test('handles event without action mapping', async () => {
    // Events with mapping but no action type are silently skipped
    const destinationWithEnv = {
      ...destination,
      env: testEnv as DestinationSnowplow.Env,
    };
    elb('walker destination', {
      code: destinationWithEnv,
      config: {
        settings: {
          collectorUrl: 'https://collector.example.com',
        },
        mapping: {
          custom: {
            event: {
              // Mapping exists but no action specified
              data: { map: { id: 'data.id' } },
            },
          },
        },
      },
    });

    // Send event that has mapping but no action
    await elb('custom event', { id: '123' });

    // Should only have newTracker call, event without action is skipped
    expect(calls).toHaveLength(1);
    expect(calls[0].args[0]).toBe('newTracker');
  });

  // setPageType is from @snowplow/browser-plugin-snowplow-ecommerce
  // Must import the plugin and add setPageType to tracker functions
  describe('setPageType', () => {
    test('called when page setting is configured', async () => {
      const destinationWithEnv = {
        ...destination,
        env: testEnv as DestinationSnowplow.Env,
      };
      elb('walker destination', {
        code: destinationWithEnv,
        config: {
          settings: {
            collectorUrl: 'https://collector.example.com',
            page: { type: 'globals.page_type' },
          },
          mapping: mappingConfig,
        },
      });

      await elb(
        getEvent('page view', {
          globals: { page_type: 'product' },
        }),
      );

      expect(calls).toContainEqual({
        path: ['window', 'snowplow'],
        args: ['setPageType', { type: 'product' }],
      });
    });

    test('only called once for same value', async () => {
      const destinationWithEnv = {
        ...destination,
        env: testEnv as DestinationSnowplow.Env,
      };
      elb('walker destination', {
        code: destinationWithEnv,
        config: {
          settings: {
            collectorUrl: 'https://collector.example.com',
            page: { type: 'globals.page_type' },
          },
          mapping: mappingConfig,
        },
      });

      // First event with page_type
      await elb(
        getEvent('page view', {
          globals: { page_type: 'product' },
        }),
      );

      // Second event with same page_type
      await elb(
        getEvent('product view', {
          globals: { page_type: 'product' },
        }),
      );

      // Count setPageType calls
      const setPageTypeCalls = calls.filter((c) => c.args[0] === 'setPageType');
      expect(setPageTypeCalls).toHaveLength(1);
    });

    test('called again when value changes', async () => {
      const destinationWithEnv = {
        ...destination,
        env: testEnv as DestinationSnowplow.Env,
      };
      elb('walker destination', {
        code: destinationWithEnv,
        config: {
          settings: {
            collectorUrl: 'https://collector.example.com',
            page: { type: 'globals.page_type' },
          },
          mapping: mappingConfig,
        },
      });

      // First event with page_type 'product'
      await elb(
        getEvent('page view', {
          globals: { page_type: 'product' },
        }),
      );

      // Second event with different page_type 'checkout'
      await elb(
        getEvent('page view', {
          globals: { page_type: 'checkout' },
        }),
      );

      // Should have two setPageType calls with different values
      const setPageTypeCalls = calls.filter((c) => c.args[0] === 'setPageType');
      expect(setPageTypeCalls).toHaveLength(2);
      expect(setPageTypeCalls[0].args[1]).toEqual({ type: 'product' });
      expect(setPageTypeCalls[1].args[1]).toEqual({ type: 'checkout' });
    });

    test('not called when type resolves to undefined', async () => {
      const destinationWithEnv = {
        ...destination,
        env: testEnv as DestinationSnowplow.Env,
      };
      elb('walker destination', {
        code: destinationWithEnv,
        config: {
          settings: {
            collectorUrl: 'https://collector.example.com',
            page: { type: 'globals.page_type' }, // Will be undefined if not in globals
          },
          mapping: mappingConfig,
        },
      });

      // Event without globals.page_type
      await elb(getEvent('page view'));

      const setPageTypeCalls = calls.filter((c) => c.args[0] === 'setPageType');
      expect(setPageTypeCalls).toHaveLength(0);
    });

    test('works with static value', async () => {
      const destinationWithEnv = {
        ...destination,
        env: testEnv as DestinationSnowplow.Env,
      };
      elb('walker destination', {
        code: destinationWithEnv,
        config: {
          settings: {
            collectorUrl: 'https://collector.example.com',
            page: { type: { value: 'homepage' } },
          },
          mapping: mappingConfig,
        },
      });

      await elb(getEvent('page view'));

      expect(calls).toContainEqual({
        path: ['window', 'snowplow'],
        args: ['setPageType', { type: 'homepage' }],
      });
    });

    test('includes language and locale when configured', async () => {
      const destinationWithEnv = {
        ...destination,
        env: testEnv as DestinationSnowplow.Env,
      };
      elb('walker destination', {
        code: destinationWithEnv,
        config: {
          settings: {
            collectorUrl: 'https://collector.example.com',
            page: {
              type: 'globals.page_type',
              language: 'globals.language',
              locale: { value: 'en-US' },
            },
          },
          mapping: mappingConfig,
        },
      });

      await elb(
        getEvent('page view', {
          globals: { page_type: 'product', language: 'en' },
        }),
      );

      expect(calls).toContainEqual({
        path: ['window', 'snowplow'],
        args: [
          'setPageType',
          { type: 'product', language: 'en', locale: 'en-US' },
        ],
      });
    });

    test('only includes language and locale when resolved to string', async () => {
      const destinationWithEnv = {
        ...destination,
        env: testEnv as DestinationSnowplow.Env,
      };
      elb('walker destination', {
        code: destinationWithEnv,
        config: {
          settings: {
            collectorUrl: 'https://collector.example.com',
            page: {
              type: 'globals.page_type',
              language: 'globals.language', // Will be undefined
              locale: 'globals.locale', // Will be undefined
            },
          },
          mapping: mappingConfig,
        },
      });

      await elb(
        getEvent('page view', {
          globals: { page_type: 'product' },
        }),
      );

      // Should only have type, not language or locale
      expect(calls).toContainEqual({
        path: ['window', 'snowplow'],
        args: ['setPageType', { type: 'product' }],
      });
    });
  });

  describe('activityTracking', () => {
    test('enables activity tracking when configured', async () => {
      const destinationWithEnv = {
        ...destination,
        env: testEnv as DestinationSnowplow.Env,
      };
      elb('walker destination', {
        code: destinationWithEnv,
        config: {
          settings: {
            collectorUrl: 'https://collector.example.com',
            activityTracking: {
              minimumVisitLength: 10,
              heartbeatDelay: 30,
            },
          },
          mapping: mappingConfig,
        },
      });

      await elb(getEvent('page view'));

      const activityCall = calls.find(
        (c) => c.args[0] === 'enableActivityTracking',
      );
      expect(activityCall).toBeDefined();
      expect(activityCall?.args[1]).toEqual({
        minimumVisitLength: 10,
        heartbeatDelay: 30,
      });
    });

    test('activity tracking called before page view', async () => {
      const destinationWithEnv = {
        ...destination,
        env: testEnv as DestinationSnowplow.Env,
      };
      elb('walker destination', {
        code: destinationWithEnv,
        config: {
          settings: {
            collectorUrl: 'https://collector.example.com',
            activityTracking: {
              minimumVisitLength: 10,
              heartbeatDelay: 30,
            },
            pageViewEvent: 'page view',
          },
          mapping: mappingConfig,
        },
      });

      await elb(getEvent('page view'));

      const activityIndex = calls.findIndex(
        (c) => c.args[0] === 'enableActivityTracking',
      );
      const pageViewIndex = calls.findIndex(
        (c) => c.args[0] === 'trackPageView',
      );

      expect(activityIndex).toBeLessThan(pageViewIndex);
    });

    test('no activity tracking when not configured', async () => {
      const destinationWithEnv = {
        ...destination,
        env: testEnv as DestinationSnowplow.Env,
      };
      elb('walker destination', {
        code: destinationWithEnv,
        config: {
          settings: {
            collectorUrl: 'https://collector.example.com',
          },
          mapping: mappingConfig,
        },
      });

      await elb(getEvent('page view'));

      const activityCall = calls.find(
        (c) => c.args[0] === 'enableActivityTracking',
      );
      expect(activityCall).toBeUndefined();
    });
  });

  describe('page view configuration', () => {
    test('custom pageViewEvent triggers trackPageView', async () => {
      const destinationWithEnv = {
        ...destination,
        env: testEnv as DestinationSnowplow.Env,
      };
      elb('walker destination', {
        code: destinationWithEnv,
        config: {
          settings: {
            collectorUrl: 'https://collector.example.com',
            pageViewEvent: 'screen view',
          },
        },
      });

      await elb('screen view', {});

      const pageViewCall = calls.find((c) => c.args[0] === 'trackPageView');
      expect(pageViewCall).toBeDefined();
    });

    test('no trackPageView without explicit pageViewEvent', async () => {
      const destinationWithEnv = {
        ...destination,
        env: testEnv as DestinationSnowplow.Env,
      };
      elb('walker destination', {
        code: destinationWithEnv,
        config: {
          settings: {
            collectorUrl: 'https://collector.example.com',
            // No pageViewEvent specified - should NOT call trackPageView
          },
        },
      });

      await elb('page view', {});

      const pageViewCall = calls.find((c) => c.args[0] === 'trackPageView');
      expect(pageViewCall).toBeUndefined();
    });
  });

  describe('plugins', () => {
    test('loads URL-based plugin', async () => {
      const destinationWithEnv = {
        ...destination,
        env: testEnv as DestinationSnowplow.Env,
      };
      elb('walker destination', {
        code: destinationWithEnv,
        config: {
          settings: {
            collectorUrl: 'https://collector.example.com',
            plugins: [
              {
                url: 'https://cdn.example.com/link-click.js',
                name: ['snowplowLinkClickTracking', 'LinkClickTrackingPlugin'],
              },
            ],
          },
        },
      });

      await elb(getEvent());

      const addPluginCall = calls.find((c) => c.args[0] === 'addPlugin');
      expect(addPluginCall).toBeDefined();
      expect(addPluginCall?.args[1]).toBe(
        'https://cdn.example.com/link-click.js',
      );
      expect(addPluginCall?.args[2]).toEqual([
        'snowplowLinkClickTracking',
        'LinkClickTrackingPlugin',
      ]);
    });

    test('derives enable method from plugin name', async () => {
      const destinationWithEnv = {
        ...destination,
        env: testEnv as DestinationSnowplow.Env,
      };
      elb('walker destination', {
        code: destinationWithEnv,
        config: {
          settings: {
            collectorUrl: 'https://collector.example.com',
            plugins: [
              {
                url: 'https://cdn.example.com/link-click.js',
                name: ['snowplowLinkClickTracking', 'LinkClickTrackingPlugin'],
                options: { trackContent: true },
              },
            ],
          },
        },
      });

      await elb(getEvent());

      const enableCall = calls.find(
        (c) => c.args[0] === 'enableLinkClickTracking',
      );
      expect(enableCall).toBeDefined();
      expect(enableCall?.args[1]).toEqual({ trackContent: true });
    });

    test('uses custom enable method when provided', async () => {
      const destinationWithEnv = {
        ...destination,
        env: testEnv as DestinationSnowplow.Env,
      };
      elb('walker destination', {
        code: destinationWithEnv,
        config: {
          settings: {
            collectorUrl: 'https://collector.example.com',
            plugins: [
              {
                url: 'https://cdn.example.com/custom.js',
                name: ['customPlugin', 'CustomPlugin'],
                enableMethod: 'activateCustomPlugin',
                options: { enabled: true },
              },
            ],
          },
        },
      });

      await elb(getEvent());

      const enableCall = calls.find(
        (c) => c.args[0] === 'activateCustomPlugin',
      );
      expect(enableCall).toBeDefined();
    });

    test('fails init with config when settings.tracker meets URL plugins', async () => {
      const { elb: push } = await startFlow({
        destinations: {
          snowplow: {
            // The module's own export: StepError's class must be the
            // collector's, which a requireActual copy is not.
            code: destinationSnowplow,
            config: {
              settings: {
                collectorUrl: 'https://collector.example.com',
                tracker: {
                  newTracker: () => undefined,
                  trackSelfDescribingEvent: () => undefined,
                },
                plugins: [
                  {
                    url: 'https://cdn.example.com/form-tracking.js',
                    name: ['snowplowFormTracking', 'FormTrackingPlugin'],
                  },
                ],
              },
            },
          },
        },
      });

      const result = await push(getEvent('page view'));
      expect(result.ok).toBe(false);
      expect(result.failed?.snowplow?.reason).toMatchObject({
        code: 'config',
        message:
          'Snowplow loads the URL plugins in settings.plugins (FormTrackingPlugin) only with sp.js, not with settings.tracker: load them on your own tracker, or drop settings.tracker so walkerOS loads them',
      });
    });
  });

  describe('anonymousTracking', () => {
    test('enables anonymous tracking with boolean true', async () => {
      const destinationWithEnv = {
        ...destination,
        env: testEnv as DestinationSnowplow.Env,
      };
      elb('walker destination', {
        code: destinationWithEnv,
        config: {
          settings: {
            collectorUrl: 'https://collector.example.com',
            anonymousTracking: true,
          },
        },
      });

      await elb(getEvent());

      const initCall = calls.find(
        (c) =>
          c.path.join('.') === 'window.snowplow' && c.args[0] === 'newTracker',
      );
      expect(initCall).toBeDefined();
      expect(initCall?.args[3]).toMatchObject({
        anonymousTracking: true,
      });
    });

    test('enables anonymous tracking with server anonymisation', async () => {
      const destinationWithEnv = {
        ...destination,
        env: testEnv as DestinationSnowplow.Env,
      };
      elb('walker destination', {
        code: destinationWithEnv,
        config: {
          settings: {
            collectorUrl: 'https://collector.example.com',
            anonymousTracking: {
              withServerAnonymisation: true,
            },
          },
        },
      });

      await elb(getEvent());

      const initCall = calls.find(
        (c) =>
          c.path.join('.') === 'window.snowplow' && c.args[0] === 'newTracker',
      );
      expect(initCall).toBeDefined();
      expect(initCall?.args[3]).toMatchObject({
        anonymousTracking: {
          withServerAnonymisation: true,
        },
      });
    });

    test('enables anonymous tracking with session tracking', async () => {
      const destinationWithEnv = {
        ...destination,
        env: testEnv as DestinationSnowplow.Env,
      };
      elb('walker destination', {
        code: destinationWithEnv,
        config: {
          settings: {
            collectorUrl: 'https://collector.example.com',
            anonymousTracking: {
              withServerAnonymisation: true,
              withSessionTracking: true,
            },
          },
        },
      });

      await elb(getEvent());

      const initCall = calls.find(
        (c) =>
          c.path.join('.') === 'window.snowplow' && c.args[0] === 'newTracker',
      );
      expect(initCall).toBeDefined();
      expect(initCall?.args[3]).toMatchObject({
        anonymousTracking: {
          withServerAnonymisation: true,
          withSessionTracking: true,
        },
      });
    });

    test('no anonymous tracking when not configured', async () => {
      const destinationWithEnv = {
        ...destination,
        env: testEnv as DestinationSnowplow.Env,
      };
      elb('walker destination', {
        code: destinationWithEnv,
        config: {
          settings: {
            collectorUrl: 'https://collector.example.com',
          },
        },
      });

      await elb(getEvent());

      const initCall = calls.find(
        (c) =>
          c.path.join('.') === 'window.snowplow' && c.args[0] === 'newTracker',
      );
      expect(initCall).toBeDefined();
      // When not configured, anonymousTracking should be undefined/falsy
      expect(
        (initCall?.args[3] as Record<string, unknown>)?.anonymousTracking,
      ).toBeFalsy();
    });
  });

  describe('session context', () => {
    test('enables client_session context when session is true', async () => {
      const destinationWithEnv = {
        ...destination,
        env: testEnv as DestinationSnowplow.Env,
      };
      elb('walker destination', {
        code: destinationWithEnv,
        config: {
          settings: {
            collectorUrl: 'https://collector.example.com',
            contexts: {
              session: true,
            },
          },
        },
      });

      await elb(getEvent());

      const initCall = calls.find(
        (c) =>
          c.path.join('.') === 'window.snowplow' && c.args[0] === 'newTracker',
      );
      expect(initCall).toBeDefined();
      expect(initCall?.args[3]).toMatchObject({
        contexts: {
          session: true,
        },
      });
    });
  });

  describe('browser context', () => {
    test('enables browser context when configured', async () => {
      const destinationWithEnv = {
        ...destination,
        env: testEnv as DestinationSnowplow.Env,
      };
      elb('walker destination', {
        code: destinationWithEnv,
        config: {
          settings: {
            collectorUrl: 'https://collector.example.com',
            contexts: {
              browser: true,
            },
          },
        },
      });

      await elb(getEvent());

      const initCall = calls.find(
        (c) =>
          c.path.join('.') === 'window.snowplow' && c.args[0] === 'newTracker',
      );
      expect(initCall).toBeDefined();
      expect(initCall?.args[3]).toMatchObject({
        contexts: {
          browser: true,
        },
      });
    });

    test('combines multiple context options', async () => {
      const destinationWithEnv = {
        ...destination,
        env: testEnv as DestinationSnowplow.Env,
      };
      elb('walker destination', {
        code: destinationWithEnv,
        config: {
          settings: {
            collectorUrl: 'https://collector.example.com',
            contexts: {
              webPage: true,
              session: true,
              browser: true,
            },
          },
        },
      });

      await elb(getEvent());

      const initCall = calls.find(
        (c) =>
          c.path.join('.') === 'window.snowplow' && c.args[0] === 'newTracker',
      );
      expect(initCall).toBeDefined();
      expect(initCall?.args[3]).toMatchObject({
        contexts: {
          webPage: true,
          session: true,
          browser: true,
        },
      });
    });
  });

  describe('setUserId', () => {
    test('does not call setUserId when value is not available', async () => {
      const destinationWithEnv = {
        ...destination,
        env: testEnv as DestinationSnowplow.Env,
      };
      elb('walker destination', {
        code: destinationWithEnv,
        config: {
          settings: {
            collectorUrl: 'https://collector.example.com',
            userId: 'user.id',
          },
          mapping: mappingConfig,
        },
      });

      // Event without user.id (explicitly set user to empty object)
      await elb(
        getEvent('page view', {
          user: {} as WalkerOS.User,
        }),
      );

      const setUserIdCalls = calls.filter((c) => c.args[0] === 'setUserId');
      expect(setUserIdCalls).toHaveLength(0);
    });

    test('sets userId on first event where value becomes available', async () => {
      const destinationWithEnv = {
        ...destination,
        env: testEnv as DestinationSnowplow.Env,
      };
      elb('walker destination', {
        code: destinationWithEnv,
        config: {
          settings: {
            collectorUrl: 'https://collector.example.com',
            userId: 'user.id',
          },
          mapping: mappingConfig,
        },
      });

      // First event - no user.id
      await elb(
        getEvent('page view', {
          user: {} as WalkerOS.User,
        }),
      );

      // Second event - user available
      await elb(
        getEvent('page view', {
          user: { id: 'user-123' },
        }),
      );

      expect(calls).toContainEqual({
        path: ['window', 'snowplow'],
        args: ['setUserId', 'user-123'],
      });
    });

    test('does not call setUserId when not configured', async () => {
      const destinationWithEnv = {
        ...destination,
        env: testEnv as DestinationSnowplow.Env,
      };
      elb('walker destination', {
        code: destinationWithEnv,
        config: {
          settings: {
            collectorUrl: 'https://collector.example.com',
            // No userId setting
          },
          mapping: mappingConfig,
        },
      });

      await elb(
        getEvent('page view', {
          user: { id: 'user-123' },
        }),
      );

      const setUserIdCalls = calls.filter((c) => c.args[0] === 'setUserId');
      expect(setUserIdCalls).toHaveLength(0);
    });
  });

  describe('instance-scoped state (SSR-safe)', () => {
    test('separate destination instances have independent user id state', async () => {
      const destination1 = {
        ...destination,
        env: testEnv as DestinationSnowplow.Env,
      };
      const destination2 = {
        ...destination,
        env: testEnv as DestinationSnowplow.Env,
      };

      const { elb: elb1 } = await startFlow({
        destinations: {
          sp1: {
            code: destination1,
            config: {
              settings: {
                collectorUrl: 'https://collector.example.com',
                userId: 'user.id',
              },
              mapping: mappingConfig,
            },
          },
        },
      });

      const { elb: elb2 } = await startFlow({
        destinations: {
          sp2: {
            code: destination2,
            config: {
              settings: {
                collectorUrl: 'https://collector.example.com',
                userId: 'user.id',
              },
              mapping: mappingConfig,
            },
          },
        },
      });

      await elb1(getEvent('page view', { user: { id: 'user-A' } }));
      await elb2(getEvent('page view', { user: { id: 'user-B' } }));

      const setUserIdCalls = calls.filter((c) => c.args[0] === 'setUserId');
      expect(setUserIdCalls).toHaveLength(2);
      expect(setUserIdCalls[0].args[1]).toBe('user-A');
      expect(setUserIdCalls[1].args[1]).toBe('user-B');
    });
  });

  describe('globalContexts', () => {
    test('adds static global context', async () => {
      const destinationWithEnv = {
        ...destination,
        env: testEnv as DestinationSnowplow.Env,
      };
      elb('walker destination', {
        code: destinationWithEnv,
        config: {
          settings: {
            collectorUrl: 'https://collector.example.com',
            globalContexts: [
              {
                schema: 'iglu:com.example/app_info/jsonschema/1-0-0',
                data: { version: '1.0.0', environment: 'production' },
              },
            ],
          },
        },
      });

      await elb(getEvent());

      const addContextsCall = calls.find(
        (c) => c.args[0] === 'addGlobalContexts',
      );
      expect(addContextsCall).toBeDefined();
      expect(addContextsCall?.args[1]).toContainEqual({
        schema: 'iglu:com.example/app_info/jsonschema/1-0-0',
        data: { version: '1.0.0', environment: 'production' },
      });
    });

    test('adds function-based global context', async () => {
      const contextGenerator = jest.fn(() => ({
        schema: 'iglu:com.example/consent/jsonschema/1-0-0',
        data: { advertising: true },
      }));

      const destinationWithEnv = {
        ...destination,
        env: testEnv as DestinationSnowplow.Env,
      };
      elb('walker destination', {
        code: destinationWithEnv,
        config: {
          settings: {
            collectorUrl: 'https://collector.example.com',
            globalContexts: [contextGenerator],
          },
        },
      });

      await elb(getEvent());

      const addContextsCall = calls.find(
        (c) => c.args[0] === 'addGlobalContexts',
      );
      expect(addContextsCall).toBeDefined();
      // The function itself should be passed to Snowplow
      expect(addContextsCall?.args[1]).toContainEqual(contextGenerator);
    });

    test('no global contexts call when not configured', async () => {
      const destinationWithEnv = {
        ...destination,
        env: testEnv as DestinationSnowplow.Env,
      };
      elb('walker destination', {
        code: destinationWithEnv,
        config: {
          settings: {
            collectorUrl: 'https://collector.example.com',
          },
        },
      });

      await elb(getEvent());

      const addContextsCall = calls.find(
        (c) => c.args[0] === 'addGlobalContexts',
      );
      expect(addContextsCall).toBeUndefined();
    });
  });

  describe('context loop expansion', () => {
    test('context with mixed loop and non-loop entities', async () => {
      const event = {
        ...getEvent('order complete'),
        data: {
          id: 'ORD-123',
          value: 1048,
          currency: 'USD',
        },
        nested: [
          { type: 'product', data: { id: 'P1', name: 'Laptop', price: 999 } },
          { type: 'product', data: { id: 'P2', name: 'Mouse', price: 49 } },
        ],
      };

      const destinationWithEnv = {
        ...destination,
        env: testEnv as DestinationSnowplow.Env,
      };
      elb('walker destination', {
        code: destinationWithEnv,
        config: {
          settings: {
            collectorUrl: 'https://collector.example.com',
          },
          mapping: {
            order: {
              complete: {
                name: 'transaction',
                settings: {
                  context: [
                    // Non-loop: single transaction entity
                    {
                      schema:
                        'iglu:com.snowplowanalytics.snowplow.ecommerce/transaction/jsonschema/1-0-0',
                      data: {
                        transaction_id: 'data.id',
                        revenue: 'data.value',
                        currency: 'data.currency',
                      },
                    },
                    // Loop: multiple product entities
                    {
                      schema:
                        'iglu:com.snowplowanalytics.snowplow.ecommerce/product/jsonschema/1-0-0',
                      data: {
                        loop: [
                          'nested',
                          {
                            map: {
                              id: 'data.id',
                              name: 'data.name',
                              price: 'data.price',
                            },
                          },
                        ],
                      },
                    },
                  ],
                },
              },
            },
          },
        },
      });

      await elb(event);

      const trackCall = calls.find(
        (c) => c.args[0] === 'trackSelfDescribingEvent',
      );
      expect(trackCall).toBeDefined();

      const selfDescribingEvent = trackCall?.args[1] as { context?: unknown[] };
      // 1 transaction + 2 products = 3 context entities
      expect(selfDescribingEvent.context).toHaveLength(3);

      // Verify transaction entity
      expect(selfDescribingEvent.context).toContainEqual({
        schema:
          'iglu:com.snowplowanalytics.snowplow.ecommerce/transaction/jsonschema/1-0-0',
        data: { transaction_id: 'ORD-123', revenue: 1048, currency: 'USD' },
      });

      // Verify product entities
      expect(selfDescribingEvent.context).toContainEqual({
        schema:
          'iglu:com.snowplowanalytics.snowplow.ecommerce/product/jsonschema/1-0-0',
        data: { id: 'P1', name: 'Laptop', price: 999 },
      });
      expect(selfDescribingEvent.context).toContainEqual({
        schema:
          'iglu:com.snowplowanalytics.snowplow.ecommerce/product/jsonschema/1-0-0',
        data: { id: 'P2', name: 'Mouse', price: 49 },
      });
    });

    test('context loop with empty source array creates no entities', async () => {
      const event = {
        ...getEvent('order complete'),
        nested: [], // Empty array
      };

      const destinationWithEnv = {
        ...destination,
        env: testEnv as DestinationSnowplow.Env,
      };
      elb('walker destination', {
        code: destinationWithEnv,
        config: {
          settings: {
            collectorUrl: 'https://collector.example.com',
          },
          mapping: {
            order: {
              complete: {
                name: 'transaction',
                settings: {
                  context: [
                    {
                      schema:
                        'iglu:com.snowplowanalytics.snowplow.ecommerce/product/jsonschema/1-0-0',
                      data: {
                        loop: ['nested', { map: { id: 'data.id' } }],
                      },
                    },
                  ],
                },
              },
            },
          },
        },
      });

      await elb(event);

      const trackCall = calls.find(
        (c) => c.args[0] === 'trackSelfDescribingEvent',
      );
      expect(trackCall).toBeDefined();

      const selfDescribingEvent = trackCall?.args[1] as { context?: unknown[] };
      // No context when source array is empty
      expect(selfDescribingEvent.context).toBeUndefined();
    });
  });

  describe('utility functions', () => {
    test('clearUserData calls snowplow clearUserData', () => {
      clearUserData(testEnv as DestinationSnowplow.Env);

      expect(calls).toContainEqual({
        path: ['window', 'snowplow'],
        args: ['clearUserData'],
      });
    });

    test('enableAnonymousTracking calls snowplow enableAnonymousTracking', () => {
      enableAnonymousTracking(undefined, testEnv as DestinationSnowplow.Env);

      expect(calls).toContainEqual({
        path: ['window', 'snowplow'],
        args: ['enableAnonymousTracking'],
      });
    });

    test('disableAnonymousTracking calls snowplow disableAnonymousTracking', () => {
      disableAnonymousTracking(undefined, testEnv as DestinationSnowplow.Env);

      expect(calls).toContainEqual({
        path: ['window', 'snowplow'],
        args: ['disableAnonymousTracking'],
      });
    });

    test('disableAnonymousTracking with storage strategy', () => {
      disableAnonymousTracking(
        'cookieAndLocalStorage',
        testEnv as DestinationSnowplow.Env,
      );

      expect(calls).toContainEqual({
        path: ['window', 'snowplow'],
        args: [
          'disableAnonymousTracking',
          { stateStorageStrategy: 'cookieAndLocalStorage' },
        ],
      });
    });
  });

  describe('WEB_SCHEMAS', () => {
    test('exports web event schemas', () => {
      expect(WEB_SCHEMAS.LINK_CLICK).toBe(
        'iglu:com.snowplowanalytics.snowplow/link_click/jsonschema/1-0-1',
      );
      expect(WEB_SCHEMAS.SUBMIT_FORM).toBe(
        'iglu:com.snowplowanalytics.snowplow/submit_form/jsonschema/1-0-0',
      );
      expect(WEB_SCHEMAS.SITE_SEARCH).toBe(
        'iglu:com.snowplowanalytics.snowplow/site_search/jsonschema/1-0-0',
      );
      expect(WEB_SCHEMAS.TIMING).toBe(
        'iglu:com.snowplowanalytics.snowplow/timing/jsonschema/1-0-0',
      );
      expect(WEB_SCHEMAS.WEB_VITALS).toBe(
        'iglu:com.snowplowanalytics.snowplow/web_vitals/jsonschema/1-0-0',
      );
    });

    test('exports web context schemas', () => {
      expect(WEB_SCHEMAS.WEB_PAGE).toBe(
        'iglu:com.snowplowanalytics.snowplow/web_page/jsonschema/1-0-0',
      );
      expect(WEB_SCHEMAS.BROWSER).toBe(
        'iglu:com.snowplowanalytics.snowplow/browser_context/jsonschema/2-0-0',
      );
      expect(WEB_SCHEMAS.CLIENT_SESSION).toBe(
        'iglu:com.snowplowanalytics.snowplow/client_session/jsonschema/1-0-2',
      );
      expect(WEB_SCHEMAS.GEOLOCATION).toBe(
        'iglu:com.snowplowanalytics.snowplow/geolocation_context/jsonschema/1-1-0',
      );
    });
  });

  describe('MEDIA_SCHEMAS', () => {
    test('exports media event schemas', () => {
      expect(MEDIA_SCHEMAS.PLAY).toBe(
        'iglu:com.snowplowanalytics.snowplow.media/play_event/jsonschema/1-0-0',
      );
      expect(MEDIA_SCHEMAS.PAUSE).toBe(
        'iglu:com.snowplowanalytics.snowplow.media/pause_event/jsonschema/1-0-0',
      );
      expect(MEDIA_SCHEMAS.END).toBe(
        'iglu:com.snowplowanalytics.snowplow.media/end_event/jsonschema/1-0-0',
      );
      expect(MEDIA_SCHEMAS.READY).toBe(
        'iglu:com.snowplowanalytics.snowplow.media/ready_event/jsonschema/1-0-0',
      );
      expect(MEDIA_SCHEMAS.SEEK_START).toBe(
        'iglu:com.snowplowanalytics.snowplow.media/seek_start_event/jsonschema/1-0-0',
      );
      expect(MEDIA_SCHEMAS.SEEK_END).toBe(
        'iglu:com.snowplowanalytics.snowplow.media/seek_end_event/jsonschema/1-0-0',
      );
      expect(MEDIA_SCHEMAS.BUFFER_START).toBe(
        'iglu:com.snowplowanalytics.snowplow.media/buffer_start_event/jsonschema/1-0-0',
      );
      expect(MEDIA_SCHEMAS.BUFFER_END).toBe(
        'iglu:com.snowplowanalytics.snowplow.media/buffer_end_event/jsonschema/1-0-0',
      );
      expect(MEDIA_SCHEMAS.QUALITY_CHANGE).toBe(
        'iglu:com.snowplowanalytics.snowplow.media/quality_change_event/jsonschema/1-0-0',
      );
      expect(MEDIA_SCHEMAS.FULLSCREEN_CHANGE).toBe(
        'iglu:com.snowplowanalytics.snowplow.media/fullscreen_change_event/jsonschema/1-0-0',
      );
      expect(MEDIA_SCHEMAS.VOLUME_CHANGE).toBe(
        'iglu:com.snowplowanalytics.snowplow.media/volume_change_event/jsonschema/1-0-0',
      );
      expect(MEDIA_SCHEMAS.PLAYBACK_RATE_CHANGE).toBe(
        'iglu:com.snowplowanalytics.snowplow.media/playback_rate_change_event/jsonschema/1-0-0',
      );
      expect(MEDIA_SCHEMAS.PIP_CHANGE).toBe(
        'iglu:com.snowplowanalytics.snowplow.media/picture_in_picture_change_event/jsonschema/1-0-0',
      );
      expect(MEDIA_SCHEMAS.PING).toBe(
        'iglu:com.snowplowanalytics.snowplow.media/ping_event/jsonschema/1-0-0',
      );
      expect(MEDIA_SCHEMAS.PERCENT_PROGRESS).toBe(
        'iglu:com.snowplowanalytics.snowplow.media/percent_progress_event/jsonschema/1-0-0',
      );
      expect(MEDIA_SCHEMAS.ERROR).toBe(
        'iglu:com.snowplowanalytics.snowplow.media/error_event/jsonschema/1-0-0',
      );
    });

    test('exports ad event schemas', () => {
      expect(MEDIA_SCHEMAS.AD_BREAK_START).toBe(
        'iglu:com.snowplowanalytics.snowplow.media/ad_break_start_event/jsonschema/1-0-0',
      );
      expect(MEDIA_SCHEMAS.AD_BREAK_END).toBe(
        'iglu:com.snowplowanalytics.snowplow.media/ad_break_end_event/jsonschema/1-0-0',
      );
      expect(MEDIA_SCHEMAS.AD_START).toBe(
        'iglu:com.snowplowanalytics.snowplow.media/ad_start_event/jsonschema/1-0-0',
      );
      expect(MEDIA_SCHEMAS.AD_COMPLETE).toBe(
        'iglu:com.snowplowanalytics.snowplow.media/ad_complete_event/jsonschema/1-0-0',
      );
      expect(MEDIA_SCHEMAS.AD_SKIP).toBe(
        'iglu:com.snowplowanalytics.snowplow.media/ad_skip_event/jsonschema/1-0-0',
      );
      expect(MEDIA_SCHEMAS.AD_CLICK).toBe(
        'iglu:com.snowplowanalytics.snowplow.media/ad_click_event/jsonschema/1-0-0',
      );
      expect(MEDIA_SCHEMAS.AD_PAUSE).toBe(
        'iglu:com.snowplowanalytics.snowplow.media/ad_pause_event/jsonschema/1-0-0',
      );
      expect(MEDIA_SCHEMAS.AD_RESUME).toBe(
        'iglu:com.snowplowanalytics.snowplow.media/ad_resume_event/jsonschema/1-0-0',
      );
      expect(MEDIA_SCHEMAS.AD_QUARTILE).toBe(
        'iglu:com.snowplowanalytics.snowplow.media/ad_quartile_event/jsonschema/1-0-0',
      );
    });

    test('exports media context schemas', () => {
      expect(MEDIA_SCHEMAS.MEDIA_PLAYER).toBe(
        'iglu:com.snowplowanalytics.snowplow/media_player/jsonschema/2-0-0',
      );
      expect(MEDIA_SCHEMAS.SESSION).toBe(
        'iglu:com.snowplowanalytics.snowplow.media/session/jsonschema/1-0-0',
      );
      expect(MEDIA_SCHEMAS.AD).toBe(
        'iglu:com.snowplowanalytics.snowplow.media/ad/jsonschema/1-0-0',
      );
      expect(MEDIA_SCHEMAS.AD_BREAK).toBe(
        'iglu:com.snowplowanalytics.snowplow.media/ad_break/jsonschema/1-0-0',
      );
    });
  });

  describe('MEDIA_ACTIONS', () => {
    test('exports media action types', () => {
      expect(MEDIA_ACTIONS.PLAY).toBe('play');
      expect(MEDIA_ACTIONS.PAUSE).toBe('pause');
      expect(MEDIA_ACTIONS.END).toBe('end');
      expect(MEDIA_ACTIONS.READY).toBe('ready');
      expect(MEDIA_ACTIONS.SEEK_START).toBe('seek_start');
      expect(MEDIA_ACTIONS.SEEK_END).toBe('seek_end');
      expect(MEDIA_ACTIONS.BUFFER_START).toBe('buffer_start');
      expect(MEDIA_ACTIONS.BUFFER_END).toBe('buffer_end');
      expect(MEDIA_ACTIONS.QUALITY_CHANGE).toBe('quality_change');
      expect(MEDIA_ACTIONS.FULLSCREEN_CHANGE).toBe('fullscreen_change');
      expect(MEDIA_ACTIONS.VOLUME_CHANGE).toBe('volume_change');
      expect(MEDIA_ACTIONS.PLAYBACK_RATE_CHANGE).toBe('playback_rate_change');
      expect(MEDIA_ACTIONS.PIP_CHANGE).toBe('pip_change');
      expect(MEDIA_ACTIONS.PING).toBe('ping');
      expect(MEDIA_ACTIONS.PERCENT_PROGRESS).toBe('percent_progress');
      expect(MEDIA_ACTIONS.ERROR).toBe('error');
    });

    test('exports ad action types', () => {
      expect(MEDIA_ACTIONS.AD_BREAK_START).toBe('ad_break_start');
      expect(MEDIA_ACTIONS.AD_BREAK_END).toBe('ad_break_end');
      expect(MEDIA_ACTIONS.AD_START).toBe('ad_start');
      expect(MEDIA_ACTIONS.AD_COMPLETE).toBe('ad_complete');
      expect(MEDIA_ACTIONS.AD_SKIP).toBe('ad_skip');
      expect(MEDIA_ACTIONS.AD_CLICK).toBe('ad_click');
      expect(MEDIA_ACTIONS.AD_PAUSE).toBe('ad_pause');
      expect(MEDIA_ACTIONS.AD_RESUME).toBe('ad_resume');
      expect(MEDIA_ACTIONS.AD_QUARTILE).toBe('ad_quartile');
    });
  });

  describe('trackStructEvent', () => {
    test('calls trackStructEvent when struct mapping is present', async () => {
      const destinationWithEnv = {
        ...destination,
        env: testEnv as DestinationSnowplow.Env,
      };
      elb('walker destination', {
        code: destinationWithEnv,
        config: {
          settings: {
            collectorUrl: 'https://collector.example.com',
          },
          mapping: {
            button: {
              click: {
                settings: {
                  struct: {
                    category: { value: 'ui' },
                    action: { value: 'click' },
                  },
                },
              },
            },
          },
        },
      });

      await elb('button click', { button_name: 'submit' });

      expect(calls).toContainEqual({
        path: ['window', 'snowplow'],
        args: [
          'trackStructEvent',
          {
            category: 'ui',
            action: 'click',
            timestamp: { type: 'dtm', value: expect.any(Number) },
          },
        ],
      });
    });

    test('includes optional label, property, and value', async () => {
      const destinationWithEnv = {
        ...destination,
        env: testEnv as DestinationSnowplow.Env,
      };
      elb('walker destination', {
        code: destinationWithEnv,
        config: {
          settings: {
            collectorUrl: 'https://collector.example.com',
          },
          mapping: {
            button: {
              click: {
                settings: {
                  struct: {
                    category: { value: 'ui' },
                    action: { value: 'click' },
                    label: 'data.button_name',
                    property: 'data.section',
                    value: 'data.position',
                  },
                },
              },
            },
          },
        },
      });

      await elb('button click', {
        button_name: 'submit',
        section: 'header',
        position: 3,
      });

      expect(calls).toContainEqual({
        path: ['window', 'snowplow'],
        args: [
          'trackStructEvent',
          {
            category: 'ui',
            action: 'click',
            label: 'submit',
            property: 'header',
            value: 3,
            timestamp: { type: 'dtm', value: expect.any(Number) },
          },
        ],
      });
    });

    test('skips event when category is missing', async () => {
      const destinationWithEnv = {
        ...destination,
        env: testEnv as DestinationSnowplow.Env,
      };
      elb('walker destination', {
        code: destinationWithEnv,
        config: {
          settings: {
            collectorUrl: 'https://collector.example.com',
          },
          mapping: {
            button: {
              click: {
                settings: {
                  struct: {
                    category: 'data.category', // Will be undefined
                    action: { value: 'click' },
                  },
                },
              },
            },
          },
        },
      });

      await elb('button click', { button_name: 'submit' });

      // Should only have newTracker call, no trackStructEvent
      const structEventCalls = calls.filter(
        (c) => c.args[0] === 'trackStructEvent',
      );
      expect(structEventCalls).toHaveLength(0);
    });

    test('skips event when action is missing', async () => {
      const destinationWithEnv = {
        ...destination,
        env: testEnv as DestinationSnowplow.Env,
      };
      elb('walker destination', {
        code: destinationWithEnv,
        config: {
          settings: {
            collectorUrl: 'https://collector.example.com',
          },
          mapping: {
            button: {
              click: {
                settings: {
                  struct: {
                    category: { value: 'ui' },
                    action: 'data.action', // Will be undefined
                  },
                },
              },
            },
          },
        },
      });

      await elb('button click', { button_name: 'submit' });

      // Should only have newTracker call, no trackStructEvent
      const structEventCalls = calls.filter(
        (c) => c.args[0] === 'trackStructEvent',
      );
      expect(structEventCalls).toHaveLength(0);
    });

    test('does not call trackSelfDescribingEvent when struct is used', async () => {
      const destinationWithEnv = {
        ...destination,
        env: testEnv as DestinationSnowplow.Env,
      };
      elb('walker destination', {
        code: destinationWithEnv,
        config: {
          settings: {
            collectorUrl: 'https://collector.example.com',
          },
          mapping: {
            button: {
              click: {
                name: 'product_view', // Would trigger self-describing if struct wasn't present
                settings: {
                  struct: {
                    category: { value: 'ui' },
                    action: { value: 'click' },
                  },
                },
              },
            },
          },
        },
      });

      await elb('button click', { button_name: 'submit' });

      // Should have trackStructEvent, NOT trackSelfDescribingEvent
      const selfDescCalls = calls.filter(
        (c) => c.args[0] === 'trackSelfDescribingEvent',
      );
      const structCalls = calls.filter((c) => c.args[0] === 'trackStructEvent');

      expect(selfDescCalls).toHaveLength(0);
      expect(structCalls).toHaveLength(1);
    });

    test('uses dynamic category and action from event data', async () => {
      const destinationWithEnv = {
        ...destination,
        env: testEnv as DestinationSnowplow.Env,
      };
      elb('walker destination', {
        code: destinationWithEnv,
        config: {
          settings: {
            collectorUrl: 'https://collector.example.com',
          },
          mapping: {
            interaction: {
              track: {
                settings: {
                  struct: {
                    category: 'data.event_category',
                    action: 'data.event_action',
                  },
                },
              },
            },
          },
        },
      });

      await elb('interaction track', {
        event_category: 'navigation',
        event_action: 'menu_open',
      });

      expect(calls).toContainEqual({
        path: ['window', 'snowplow'],
        args: [
          'trackStructEvent',
          {
            category: 'navigation',
            action: 'menu_open',
            timestamp: { type: 'dtm', value: expect.any(Number) },
          },
        ],
      });
    });
  });

  describe('logging warnings', () => {
    test('logs warning when struct category is missing', async () => {
      const destinationWithEnv = {
        ...destination,
        env: testEnv as DestinationSnowplow.Env,
      };
      elb('walker destination', {
        code: destinationWithEnv,
        config: {
          settings: {
            collectorUrl: 'https://collector.example.com',
          },
          mapping: {
            button: {
              click: {
                settings: {
                  struct: {
                    category: 'data.category', // Will be undefined
                    action: { value: 'click' },
                  },
                },
              },
            },
          },
        },
      });

      calls = [];
      await elb('button click'); // No data.category

      // No trackStructEvent call should be made
      const structCalls = calls.filter(
        (c) =>
          c.path.join('.') === 'window.snowplow' &&
          c.args[0] === 'trackStructEvent',
      );
      expect(structCalls).toHaveLength(0);
    });

    test('logs warning when struct category is not a string', async () => {
      const destinationWithEnv = {
        ...destination,
        env: testEnv as DestinationSnowplow.Env,
      };
      elb('walker destination', {
        code: destinationWithEnv,
        config: {
          settings: {
            collectorUrl: 'https://collector.example.com',
          },
          mapping: {
            button: {
              click: {
                settings: {
                  struct: {
                    category: 'data.category', // Will be a number
                    action: { value: 'click' },
                  },
                },
              },
            },
          },
        },
      });

      calls = [];
      await elb('button click', { category: 123 });

      // No trackStructEvent call should be made
      const structCalls = calls.filter(
        (c) =>
          c.path.join('.') === 'window.snowplow' &&
          c.args[0] === 'trackStructEvent',
      );
      expect(structCalls).toHaveLength(0);
    });

    test('logs warning when struct action is missing', async () => {
      const destinationWithEnv = {
        ...destination,
        env: testEnv as DestinationSnowplow.Env,
      };
      elb('walker destination', {
        code: destinationWithEnv,
        config: {
          settings: {
            collectorUrl: 'https://collector.example.com',
          },
          mapping: {
            button: {
              click: {
                settings: {
                  struct: {
                    category: { value: 'ui' },
                    action: 'data.action', // Will be undefined
                  },
                },
              },
            },
          },
        },
      });

      calls = [];
      await elb('button click'); // No data.action

      // No trackStructEvent call should be made
      const structCalls = calls.filter(
        (c) =>
          c.path.join('.') === 'window.snowplow' &&
          c.args[0] === 'trackStructEvent',
      );
      expect(structCalls).toHaveLength(0);
    });

    test('logs warning when struct action is not a string', async () => {
      const destinationWithEnv = {
        ...destination,
        env: testEnv as DestinationSnowplow.Env,
      };
      elb('walker destination', {
        code: destinationWithEnv,
        config: {
          settings: {
            collectorUrl: 'https://collector.example.com',
          },
          mapping: {
            button: {
              click: {
                settings: {
                  struct: {
                    category: { value: 'ui' },
                    action: 'data.action', // Will be an object
                  },
                },
              },
            },
          },
        },
      });

      calls = [];
      await elb('button click', { action: { nested: true } });

      // No trackStructEvent call should be made
      const structCalls = calls.filter(
        (c) =>
          c.path.join('.') === 'window.snowplow' &&
          c.args[0] === 'trackStructEvent',
      );
      expect(structCalls).toHaveLength(0);
    });

    test('logs warning when event has mapping but no action name', async () => {
      const destinationWithEnv = {
        ...destination,
        env: testEnv as DestinationSnowplow.Env,
      };
      elb('walker destination', {
        code: destinationWithEnv,
        config: {
          settings: {
            collectorUrl: 'https://collector.example.com',
          },
          mapping: {
            custom: {
              event: {
                // Has context but no name - should skip
                settings: {
                  context: [
                    {
                      schema: 'iglu:com.example/context/jsonschema/1-0-0',
                      data: { id: 'data.id' },
                    },
                  ],
                },
              },
            },
          },
        },
      });

      calls = [];
      await elb('custom event', { id: '123' });

      // No trackSelfDescribingEvent call should be made
      const trackCalls = calls.filter(
        (c) =>
          c.path.join('.') === 'window.snowplow' &&
          c.args[0] === 'trackSelfDescribingEvent',
      );
      expect(trackCalls).toHaveLength(0);
    });

    test('throws when tracker not initialized during push', async () => {
      // Create a destination without initializing the tracker
      const uninitializedEnv = {
        window: { snowplow: undefined },
        document: {},
      };

      const uninitializedDestination = {
        ...destination,
        env: uninitializedEnv as DestinationSnowplow.Env,
      };

      // Try to add destination - init should fail
      elb('walker destination', {
        code: uninitializedDestination,
        config: {
          settings: {
            collectorUrl: 'https://collector.example.com',
          },
        },
      });

      // Events should be skipped since tracker is not initialized
      // (init returns false when snowplow is not available)
    });
  });

  describe('context building edge cases', () => {
    test('skips context entries without schema', async () => {
      const destinationWithEnv = {
        ...destination,
        env: testEnv as DestinationSnowplow.Env,
      };
      elb('walker destination', {
        code: destinationWithEnv,
        config: {
          settings: {
            collectorUrl: 'https://collector.example.com',
          },
          mapping: {
            product: {
              view: {
                name: 'product_view',
                settings: {
                  context: [
                    // Entry without schema - should be skipped
                    unsafeFixture<DestinationSnowplow.ContextEntity>({
                      data: { id: 'data.id' },
                    }),
                    // Valid entry - should be included
                    {
                      schema: 'iglu:com.example/product/jsonschema/1-0-0',
                      data: { name: { value: 'Test Product' } },
                    },
                  ],
                },
              },
            },
          },
        },
      });

      calls = [];
      await elb('product view', { id: 'P123' });

      const trackCall = calls.find(
        (c) =>
          c.path.join('.') === 'window.snowplow' &&
          c.args[0] === 'trackSelfDescribingEvent',
      );
      expect(trackCall).toBeDefined();

      const selfDescribingEvent = trackCall?.args[1] as { context?: unknown[] };
      // Only valid context should be included
      expect(selfDescribingEvent.context).toHaveLength(1);
      expect(selfDescribingEvent.context?.[0]).toMatchObject({
        schema: 'iglu:com.example/product/jsonschema/1-0-0',
      });
    });

    test('skips non-object context entries', async () => {
      const destinationWithEnv = {
        ...destination,
        env: testEnv as DestinationSnowplow.Env,
      };
      elb('walker destination', {
        code: destinationWithEnv,
        config: {
          settings: {
            collectorUrl: 'https://collector.example.com',
          },
          mapping: {
            product: {
              view: {
                name: 'product_view',
                settings: {
                  context: [
                    // Non-object entries - should be skipped
                    unsafeFixture<DestinationSnowplow.ContextEntity>(null),
                    unsafeFixture<DestinationSnowplow.ContextEntity>(
                      'string entry',
                    ),
                    unsafeFixture<DestinationSnowplow.ContextEntity>(123),
                    // Valid entry - should be included
                    {
                      schema: 'iglu:com.example/product/jsonschema/1-0-0',
                      data: { name: { value: 'Test Product' } },
                    },
                  ],
                },
              },
            },
          },
        },
      });

      calls = [];
      await elb('product view', { id: 'P123' });

      const trackCall = calls.find(
        (c) =>
          c.path.join('.') === 'window.snowplow' &&
          c.args[0] === 'trackSelfDescribingEvent',
      );
      expect(trackCall).toBeDefined();

      const selfDescribingEvent = trackCall?.args[1] as { context?: unknown[] };
      // Only valid context should be included
      expect(selfDescribingEvent.context).toHaveLength(1);
      expect(selfDescribingEvent.context?.[0]).toMatchObject({
        schema: 'iglu:com.example/product/jsonschema/1-0-0',
      });
    });
  });

  describe('consent tracking (on handler)', () => {
    test('skips consent tracking when consent config not set', async () => {
      const destinationWithEnv = {
        ...destination,
        env: testEnv as DestinationSnowplow.Env,
      };

      const { elb: flowElb } = await startFlow({
        destinations: {
          snowplow: {
            code: destinationWithEnv,
            config: {
              settings: {
                collectorUrl: 'https://collector.example.com',
                // No consent config
              },
            },
          },
        },
      });

      // Initialize destination first
      await flowElb('page view');

      // Grant consent
      await flowElb('walker consent', { analytics: true });

      // Should not have any consent tracking calls
      const consentCalls = calls.filter(
        (c) =>
          c.args[0] === 'trackConsentAllow' ||
          c.args[0] === 'trackConsentDeny' ||
          c.args[0] === 'trackConsentSelected',
      );
      expect(consentCalls).toHaveLength(0);
    });
  });

  describe('self-describing event data patterns', () => {
    test('media marker events send empty data {}', async () => {
      // Media events like play/pause use schemas that expect empty data
      const destinationWithEnv = {
        ...destination,
        env: testEnv as DestinationSnowplow.Env,
      };
      elb('walker destination', {
        code: destinationWithEnv,
        config: {
          settings: {
            collectorUrl: 'https://collector.example.com',
          },
          mapping: {
            video: {
              play: {
                name: 'play', // actionName
                settings: {
                  snowplow: {
                    actionSchema: MEDIA_SCHEMAS.PLAY,
                  },
                },
              },
            },
          },
        },
      });

      await elb('video play', { videoId: 'abc123' });

      const trackCall = calls.find(
        (c) => c.args[0] === 'trackSelfDescribingEvent',
      );
      expect(trackCall).toBeDefined();

      const selfDescribingEvent = trackCall?.args[1] as {
        event: { schema: string; data: unknown };
      };
      expect(selfDescribingEvent.event.schema).toBe(MEDIA_SCHEMAS.PLAY);
      // Marker events should have empty data object
      expect(selfDescribingEvent.event.data).toEqual({});
    });

    test('events with mapping.data.map use mapped data', async () => {
      // Events with data.map use the mapped values instead
      const destinationWithEnv = {
        ...destination,
        env: testEnv as DestinationSnowplow.Env,
      };
      elb('walker destination', {
        code: destinationWithEnv,
        config: {
          settings: {
            collectorUrl: 'https://collector.example.com',
          },
          mapping: {
            video: {
              progress: {
                name: 'percent_progress',
                settings: {
                  // data.map is checked by push.ts to build event data
                  data: {
                    map: {
                      percentProgress: 'data.progress',
                    },
                  },
                  snowplow: {
                    actionSchema: MEDIA_SCHEMAS.PERCENT_PROGRESS,
                  },
                },
              },
            },
          },
        },
      });

      await elb('video progress', { progress: 25 });

      const trackCall = calls.find(
        (c) => c.args[0] === 'trackSelfDescribingEvent',
      );
      expect(trackCall).toBeDefined();

      const selfDescribingEvent = trackCall?.args[1] as {
        event: { schema: string; data: unknown };
      };
      expect(selfDescribingEvent.event.schema).toBe(
        MEDIA_SCHEMAS.PERCENT_PROGRESS,
      );
      // Mapped data should be used
      expect(selfDescribingEvent.event.data).toEqual({ percentProgress: 25 });
    });

    /** The self-describing event of a video progress through a real collector. */
    async function progress(rule: SnowplowRule, handler?: Logger.Handler) {
      const { elb } = await startFlow({ logger: { handler } });
      elb('walker destination', {
        code: { ...destination, env: testEnv as DestinationSnowplow.Env },
        config: {
          settings: { collectorUrl: 'https://collector.example.com' },
          mapping: { video: { progress: rule } },
        },
      });
      await elb(
        createEvent({
          name: 'video progress',
          data: { p: 25, id: 'video-1' },
          user: { id: 'us3r', email: 'person@example.com' },
        }),
      );
      const trackCall = calls.find(
        (c) => c.args[0] === 'trackSelfDescribingEvent',
      );
      calls = [];
      return trackCall?.args[1];
    }

    test.each([
      ['the rule data', {}],
      ['settings.data', { data: { map: { secret: 'user.email' } } }],
    ])(
      "sends the rule data the collector resolved, the rule's remove applied over %s",
      async (_name, settings) => {
        const sent = await progress({
          name: 'percent_progress',
          data: { map: { percent: 'data.p', secret: 'user.email' } },
          remove: ['secret'],
          settings: {
            ...settings,
            snowplow: { actionSchema: MEDIA_SCHEMAS.PERCENT_PROGRESS },
          },
        });

        expect(sent).toMatchObject({ event: { data: { percent: 25 } } });
        expect(sent).not.toHaveProperty('event.data.secret');
      },
    );

    test.each([
      ['the rule data', { data: { map: { name: 'data.id' } } }],
      ['settings.data', { settings: { data: { map: { name: 'data.id' } } } }],
    ])(
      'keeps type on the action schema when %s maps the action data',
      async (_name, mapped) => {
        const sent = await progress({ name: 'list_view', ...mapped });

        expect(sent).toMatchObject({
          event: {
            schema: SCHEMAS.ACTION,
            data: { type: 'list_view', name: 'video-1' },
          },
        });
      },
    );

    test('reports a rule data that is not an object once and sends the event without it', async () => {
      const errors: [string, Logger.LogContext][] = [];
      const handler: Logger.Handler = (level, message, context) => {
        if (level === Level.ERROR) errors.push([message, context]);
      };

      const sent = await progress(
        { name: 'product_view', data: 'data.id' },
        handler,
      );

      expect(sent).toEqual(await progress({ name: 'product_view' }));
      expect(errors).toEqual([
        [
          'Mapped data is not an object and is not sent',
          expect.objectContaining({ code: 'not-sent' }),
        ],
      ]);
    });
  });

  describe('browser-tracker mode (TrackerFunctions)', () => {
    let mockNewTracker: jest.Mock;
    let mockTrackSelfDescribingEvent: jest.Mock;
    let mockTrackPageView: jest.Mock;
    let mockTrackStructEvent: jest.Mock;
    let mockEnableActivityTracking: jest.Mock;
    let mockAddPlugin: jest.Mock;
    let mockAddGlobalContexts: jest.Mock;
    let mockSetUserId: jest.Mock;

    beforeEach(() => {
      mockNewTracker = jest.fn();
      mockTrackSelfDescribingEvent = jest.fn();
      mockTrackPageView = jest.fn();
      mockTrackStructEvent = jest.fn();
      mockEnableActivityTracking = jest.fn();
      mockAddPlugin = jest.fn();
      mockAddGlobalContexts = jest.fn();
      mockSetUserId = jest.fn();
    });

    test('initializes tracker with TrackerFunctions', async () => {
      elb('walker destination', {
        code: destination,
        config: {
          id: 'snowplow',
          settings: {
            collectorUrl: 'https://collector.example.com',
            appId: 'test-app',
            tracker: {
              newTracker: mockNewTracker,
              trackSelfDescribingEvent: mockTrackSelfDescribingEvent,
            },
          },
        },
      });

      await elb(getEvent());

      expect(mockNewTracker).toHaveBeenCalledWith(
        'snowplow',
        'https://collector.example.com',
        expect.objectContaining({
          appId: 'test-app',
        }),
      );
    });

    test('tracks events using adapter in browser-tracker mode', async () => {
      elb('walker destination', {
        code: destination,
        config: {
          id: 'snowplow',
          settings: {
            collectorUrl: 'https://collector.example.com',
            tracker: {
              newTracker: mockNewTracker,
              trackSelfDescribingEvent: mockTrackSelfDescribingEvent,
            },
          },
          mapping: {
            product: {
              view: {
                name: 'product_view',
              },
            },
          },
        },
      });

      await elb('product view', { id: 'prod-123' });

      expect(mockTrackSelfDescribingEvent).toHaveBeenCalledWith(
        expect.objectContaining({
          event: expect.objectContaining({
            data: { type: 'product_view' },
          }),
        }),
        ['snowplow'],
      );
    });

    test('enables activity tracking via adapter', async () => {
      elb('walker destination', {
        code: destination,
        config: {
          id: 'snowplow',
          settings: {
            collectorUrl: 'https://collector.example.com',
            tracker: {
              newTracker: mockNewTracker,
              trackSelfDescribingEvent: mockTrackSelfDescribingEvent,
              enableActivityTracking: mockEnableActivityTracking,
              disableActivityTracking: jest.fn(),
            },
            activityTracking: {
              minimumVisitLength: 10,
              heartbeatDelay: 30,
            },
          },
        },
      });

      await elb(getEvent());

      expect(mockEnableActivityTracking).toHaveBeenCalledWith(
        { minimumVisitLength: 10, heartbeatDelay: 30 },
        ['snowplow'],
      );
    });

    test('adds code-based plugins via adapter', async () => {
      const mockPlugin = unsafeFixture<DestinationSnowplow.BrowserPlugin>({
        name: 'TestPlugin',
      });

      elb('walker destination', {
        code: destination,
        config: {
          id: 'snowplow',
          settings: {
            collectorUrl: 'https://collector.example.com',
            tracker: {
              newTracker: mockNewTracker,
              trackSelfDescribingEvent: mockTrackSelfDescribingEvent,
              addPlugin: mockAddPlugin,
            },
            plugins: [{ code: mockPlugin }],
          },
        },
      });

      await elb(getEvent());

      expect(mockAddPlugin).toHaveBeenCalledWith({ plugin: mockPlugin }, [
        'snowplow',
      ]);
    });

    test('adds global contexts via adapter', async () => {
      const globalContext = {
        schema: 'iglu:test/context/jsonschema/1-0-0',
        data: { key: 'value' },
      };

      elb('walker destination', {
        code: destination,
        config: {
          id: 'snowplow',
          settings: {
            collectorUrl: 'https://collector.example.com',
            tracker: {
              newTracker: mockNewTracker,
              trackSelfDescribingEvent: mockTrackSelfDescribingEvent,
              addGlobalContexts: mockAddGlobalContexts,
            },
            globalContexts: [globalContext],
          },
        },
      });

      await elb(getEvent());

      expect(mockAddGlobalContexts).toHaveBeenCalledWith(
        [globalContext],
        ['snowplow'],
      );
    });

    test('sets userId via adapter', async () => {
      elb('walker destination', {
        code: destination,
        config: {
          id: 'snowplow',
          settings: {
            collectorUrl: 'https://collector.example.com',
            tracker: {
              newTracker: mockNewTracker,
              trackSelfDescribingEvent: mockTrackSelfDescribingEvent,
              setUserId: mockSetUserId,
            },
            userId: 'user.id',
          },
          mapping: {
            product: {
              view: {
                name: 'product_view',
              },
            },
          },
        },
      });

      await elb(
        getEvent('product view', {
          user: { id: 'u123' },
        }),
      );

      expect(mockSetUserId).toHaveBeenCalledWith('u123', ['snowplow']);
    });

    test('tracks page view via adapter when trackPageView is true', async () => {
      elb('walker destination', {
        code: destination,
        config: {
          id: 'snowplow',
          settings: {
            collectorUrl: 'https://collector.example.com',
            tracker: {
              newTracker: mockNewTracker,
              trackSelfDescribingEvent: mockTrackSelfDescribingEvent,
              trackPageView: mockTrackPageView,
            },
            trackPageView: true,
          },
        },
      });

      await elb(getEvent());

      expect(mockTrackPageView).toHaveBeenCalled();
    });

    test('tracks struct events via adapter', async () => {
      elb('walker destination', {
        code: destination,
        config: {
          id: 'snowplow',
          settings: {
            collectorUrl: 'https://collector.example.com',
            tracker: {
              newTracker: mockNewTracker,
              trackSelfDescribingEvent: mockTrackSelfDescribingEvent,
              trackStructEvent: mockTrackStructEvent,
            },
          },
          mapping: {
            button: {
              click: {
                settings: {
                  struct: {
                    category: { value: 'ui' },
                    action: { value: 'click' },
                  },
                },
              },
            },
          },
        },
      });

      await elb('button click', { button_name: 'submit' });

      expect(mockTrackStructEvent).toHaveBeenCalledWith(
        {
          category: 'ui',
          action: 'click',
          timestamp: { type: 'dtm', value: expect.any(Number) },
        },
        ['snowplow'],
      );
    });

    test('logs error when newTracker is missing', async () => {
      const consoleErrorSpy = jest.spyOn(console, 'error').mockImplementation();

      elb('walker destination', {
        code: destination,
        config: {
          id: 'snowplow',
          settings: {
            collectorUrl: 'https://collector.example.com',
            tracker: unsafeFixture<DestinationSnowplow.Settings['tracker']>({
              // Missing newTracker - should fail
              trackSelfDescribingEvent: mockTrackSelfDescribingEvent,
            }),
          },
        },
      });

      await elb(getEvent());

      // The destination throws; the collector writes the one line for it.
      expect(consoleErrorSpy).toHaveBeenCalledWith(
        'ERROR',
        expect.stringContaining('destination init failed'),
        expect.objectContaining({
          type: 'snowplow',
          error: 'tracker.newTracker is required for browser-tracker mode',
        }),
      );
      consoleErrorSpy.mockRestore();
    });

    test('logs error when trackSelfDescribingEvent is missing', async () => {
      const consoleErrorSpy = jest.spyOn(console, 'error').mockImplementation();

      elb('walker destination', {
        code: destination,
        config: {
          id: 'snowplow',
          settings: {
            collectorUrl: 'https://collector.example.com',
            tracker: unsafeFixture<DestinationSnowplow.Settings['tracker']>({
              newTracker: mockNewTracker,
              // Missing trackSelfDescribingEvent - should fail
            }),
          },
        },
      });

      await elb(getEvent());

      // The destination throws; the collector writes the one line for it.
      expect(consoleErrorSpy).toHaveBeenCalledWith(
        'ERROR',
        expect.stringContaining('destination init failed'),
        expect.objectContaining({
          type: 'snowplow',
          error:
            'tracker.trackSelfDescribingEvent is required for browser-tracker mode',
        }),
      );
      consoleErrorSpy.mockRestore();
    });

    test('handles plugin with factory function and config', async () => {
      const mockPluginFactory = jest
        .fn()
        .mockReturnValue({ name: 'ConfiguredPlugin' });

      elb('walker destination', {
        code: destination,
        config: {
          id: 'snowplow',
          settings: {
            collectorUrl: 'https://collector.example.com',
            tracker: {
              newTracker: mockNewTracker,
              trackSelfDescribingEvent: mockTrackSelfDescribingEvent,
              addPlugin: mockAddPlugin,
            },
            plugins: [
              {
                code: mockPluginFactory,
                config: { option: 'value' },
              },
            ],
          },
        },
      });

      await elb(getEvent());

      expect(mockPluginFactory).toHaveBeenCalledWith({ option: 'value' });
      expect(mockAddPlugin).toHaveBeenCalledWith(
        { plugin: { name: 'ConfiguredPlugin' } },
        ['snowplow'],
      );
    });
  });
});

const collectorUrl = 'https://collector.example.com';

// One page with a recording sp.js queue and a document of its own, so no
// tracker name is claimed across tests
const page = () => {
  const calls: unknown[][] = [];
  const snowplow: DestinationSnowplow.SnowplowFunction = Object.assign(
    (...args: unknown[]) => {
      calls.push(args);
    },
    { q: [] },
  );
  const env: DestinationSnowplow.Env = {
    window: { snowplow },
    document: mockScriptDocument(),
  };
  return { calls, env };
};

describe('snowplow destination own tracker', () => {
  const minimalTracker = (): DestinationSnowplow.TrackerFunctions => ({
    newTracker: jest.fn(),
    trackSelfDescribingEvent: jest.fn(),
  });

  test('two destinations drive only their own tracker', async () => {
    const { calls, env } = page();
    const tracker = { ...minimalTracker(), setUserId: jest.fn() };
    const mapping = { product: { view: { name: 'product_view' } } };
    const { elb } = await startFlow({
      destinations: {
        eu: {
          code: { ...destinationSnowplow, env },
          config: {
            settings: { collectorUrl: 'https://eu.example.com' },
            mapping,
          },
        },
        us: {
          code: { ...destinationSnowplow, env },
          config: {
            settings: { collectorUrl: 'https://us.example.com' },
            mapping,
          },
        },
        snowplow: {
          code: { ...destinationSnowplow, env },
          config: {
            settings: { collectorUrl, tracker, userId: 'user.id' },
            mapping,
          },
        },
      },
    });

    await elb(getEvent('product view'));

    expect(calls).toContainEqual([
      'newTracker',
      'eu',
      'https://eu.example.com',
      expect.objectContaining({ appId: 'walkerOS' }),
    ]);
    expect(calls).toContainEqual([
      'newTracker',
      'us',
      'https://us.example.com',
      expect.objectContaining({ appId: 'walkerOS' }),
    ]);
    expect(
      calls
        .map(([method]) => method)
        .filter((method) => method !== 'newTracker')
        .sort(),
    ).toEqual(['trackSelfDescribingEvent:eu', 'trackSelfDescribingEvent:us']);
    expect(tracker.setUserId).toHaveBeenCalledWith('us3r', ['snowplow']);
  });

  const recordFields = {
    consentUrl: 'https://example.com/privacy',
    consentVersion: '2.0',
    domainsApplied: ['example.com'],
  };

  test.each<[string, DestinationSnowplow.Settings, string]>([
    ['trackPageView', { trackPageView: true }, 'trackPageView'],
    ['pageViewEvent', { pageViewEvent: 'page view' }, 'trackPageView'],
    ['userId', { userId: 'user.id' }, 'setUserId'],
    ['page', { page: { type: 'globals.page_type' } }, 'setPageType'],
    [
      'activityTracking',
      { activityTracking: { minimumVisitLength: 30, heartbeatDelay: 10 } },
      'enableActivityTracking, disableActivityTracking',
    ],
    ['plugins', { plugins: [{ code: {} }] }, 'addPlugin'],
    [
      'globalContexts',
      {
        globalContexts: [
          { schema: 'iglu:com.example/entity/jsonschema/1-0-0', data: {} },
        ],
      },
      'addGlobalContexts',
    ],
    [
      'consent',
      { consent: recordFields },
      'trackConsentAllow, trackConsentSelected',
    ],
    [
      'consent.recordDenial',
      { consent: { ...recordFields, recordDenial: true } },
      'trackConsentAllow, trackConsentSelected, enableAnonymousTracking, disableAnonymousTracking, trackConsentDeny, trackConsentWithdrawn',
    ],
  ])('fails init without %s', async (_, settings, missing) => {
    const { env } = page();
    const { elb } = await startFlow({
      destinations: {
        snowplow: {
          code: { ...destinationSnowplow, env },
          config: {
            settings: { collectorUrl, tracker: minimalTracker(), ...settings },
          },
        },
      },
    });

    const result = await elb(getEvent('page view'));

    expect(result.failed?.snowplow?.reason).toMatchObject({
      code: 'config',
      message: `Snowplow settings.tracker lacks ${missing}`,
    });
  });

  test('fails a struct rule without trackStructEvent', async () => {
    const { env } = page();
    const { elb } = await startFlow({
      destinations: {
        snowplow: {
          code: { ...destinationSnowplow, env },
          config: {
            settings: { collectorUrl, tracker: minimalTracker() },
            mapping: {
              product: {
                view: {
                  settings: {
                    struct: {
                      category: { value: 'ui' },
                      action: { value: 'view' },
                    },
                  },
                },
              },
            },
          },
        },
      },
    });

    const result = await elb(getEvent('product view'));

    expect(result.failed?.snowplow?.reason).toMatchObject({
      code: 'config',
      message: 'Snowplow settings.tracker.trackStructEvent is missing',
    });
  });

  test.each<[Parameters<typeof enableAnonymousTracking>[0], unknown[]]>([
    [
      { withServerAnonymisation: true, withSessionTracking: true },
      [
        'enableAnonymousTracking',
        {
          options: { withServerAnonymisation: true, withSessionTracking: true },
        },
      ],
    ],
    [
      { withServerAnonymisation: true, stateStorageStrategy: 'none' },
      [
        'enableAnonymousTracking',
        {
          options: { withServerAnonymisation: true },
          stateStorageStrategy: 'none',
        },
      ],
    ],
    [undefined, ['enableAnonymousTracking']],
  ])('helper call %#', (options, call) => {
    const { calls, env } = page();

    enableAnonymousTracking(options, env);

    expect(calls).toEqual([call]);
  });

  test.each<[string, (env: DestinationSnowplow.Env) => void]>([
    ['clearUserData', (env) => clearUserData(env)],
    [
      'enableAnonymousTracking',
      (env) => enableAnonymousTracking(undefined, env),
    ],
    [
      'disableAnonymousTracking',
      (env) => disableAnonymousTracking(undefined, env),
    ],
  ])('%s throws without sp.js', (name, helper) => {
    let thrown: unknown;
    try {
      helper({ window: {} });
    } catch (error) {
      thrown = error;
    }

    expect(thrown).toMatchObject({
      code: 'config',
      message: `Snowplow ${name} needs sp.js`,
    });
  });

  test.each<DestinationSnowplow.SnowplowPlugin>([
    { code: {} },
    { code: () => ({}), config: {} },
    {},
  ])('refuses a %j plugin with sp.js', async (plugin) => {
    const { calls, env } = page();
    const { elb } = await startFlow({
      destinations: {
        snowplow: {
          code: { ...destinationSnowplow, env },
          config: { settings: { collectorUrl, plugins: [plugin] } },
        },
      },
    });

    const result = await elb(getEvent('page view'));

    expect(result.failed?.snowplow?.reason).toMatchObject({
      code: 'config',
      message:
        'Snowplow takes code and BrowserPlugin plugins only with settings.tracker',
    });
    expect(calls).toEqual([]);
  });

  test('calls a factory without config', async () => {
    const { env } = page();
    const plugin = {};
    const factory = jest.fn(() => plugin);
    const addPlugin = jest.fn();
    const { elb } = await startFlow({
      destinations: {
        snowplow: {
          code: { ...destinationSnowplow, env },
          config: {
            settings: {
              collectorUrl,
              tracker: { ...minimalTracker(), addPlugin },
              plugins: [{ code: factory }],
            },
          },
        },
      },
    });

    await elb(getEvent('page view'));

    expect(factory).toHaveBeenCalledWith();
    expect(addPlugin).toHaveBeenCalledWith({ plugin }, ['snowplow']);
  });

  test.each<[number, boolean, Level, string]>([
    [400, false, Level.ERROR, 'Snowplow collector refused a request'],
    [503, true, Level.WARN, 'Snowplow collector request failed, retried'],
  ])(
    'reports collector answer %s',
    async (status, willRetry, level, message) => {
      const { calls, env } = page();
      const lines: Array<[Level, string, unknown]> = [];
      const handler: Logger.Handler = (lineLevel, lineMessage, context) => {
        lines.push([lineLevel, lineMessage, context]);
      };
      const { elb } = await startFlow({
        logger: { level: Level.WARN, handler },
        destinations: {
          snowplow: {
            code: { ...destinationSnowplow, env },
            config: { settings: { collectorUrl } },
          },
        },
      });
      await elb(getEvent('page view'));

      const options = calls.find(([method]) => method === 'newTracker')?.[3];
      const onRequestFailure = isObject(options) && options.onRequestFailure;
      if (typeof onRequestFailure !== 'function')
        throw new Error('newTracker got no onRequestFailure');
      onRequestFailure({ events: [], status, willRetry });

      expect(lines).toContainEqual([
        level,
        expect.stringContaining(message),
        expect.objectContaining({ code: 'transport', status }),
      ]);
    },
  );
});

describe('snowplow destination sends', () => {
  const dtm = (event: WalkerOS.Event) => ({
    timestamp: { type: 'dtm', value: event.timestamp },
  });
  const base: Pick<
    DestinationSnowplow.ConsentConfig,
    'basisForProcessing' | 'consentUrl' | 'consentVersion' | 'domainsApplied'
  > = {
    basisForProcessing: 'consent',
    consentUrl: 'https://example.com/privacy',
    consentVersion: '2.0',
    domainsApplied: ['example.com'],
  };

  /** A flow with one Snowplow destination, its sp.js calls and its lines. */
  async function flow(
    config: DestinationSnowplow.Config,
    level: Level = Level.WARN,
  ) {
    const { calls, env } = page();
    const lines: Array<[Level, string, unknown]> = [];
    const handler: Logger.Handler = (lineLevel, message, context) => {
      if (message.startsWith('Snowplow'))
        lines.push([lineLevel, message, context]);
    };
    const { elb } = await startFlow({
      logger: { level, handler },
      destinations: {
        snowplow: {
          code: { ...destinationSnowplow, env },
          config: {
            ...config,
            settings: {
              collectorUrl,
              pageViewEvent: 'page view',
              ...config.settings,
            },
          },
        },
      },
    });
    const of = (method: string) =>
      calls
        .filter(([name]) => name === `${method}:snowplow`)
        .map(([, ...args]) => args);
    return { elb, calls, lines, of };
  }

  test.each<[Array<WalkerOS.Property | undefined>, unknown[][], string[]]>([
    [
      ['user-123', 'user-456', 'user-456', undefined],
      [['user-123'], ['user-456'], [null]],
      [],
    ],
    [[42], [[42]], ['Snowplow userId is no string']],
  ])('setUserId follows %j', async (values, expected, warnings) => {
    const { elb, lines, of } = await flow({
      settings: { userId: 'globals.user_id' },
    });

    for (const value of values)
      await elb(
        getEvent('page view', {
          globals: value === undefined ? {} : { user_id: value },
        }),
      );

    expect(of('setUserId')).toEqual(expected);
    expect(lines).toEqual(
      warnings.map((message) => [
        Level.WARN,
        expect.stringContaining(message),
        expect.objectContaining({ code: 'mapping', mappingKey: 'userId' }),
      ]),
    );
  });

  test('reports a page type it cannot clear', async () => {
    const { elb, lines, of } = await flow({
      settings: { page: { type: 'globals.page_type' } },
    });

    await elb(getEvent('page view', { globals: { page_type: 'product' } }));
    await elb(getEvent('page view', { globals: {} }));

    expect(of('setPageType')).toEqual([[{ type: 'product' }]]);
    expect(lines).toEqual([
      [
        Level.ERROR,
        expect.stringContaining(
          'Snowplow keeps the earlier page type: give page.type a fallback',
        ),
        expect.objectContaining({ code: 'mapping', mappingKey: 'page.type' }),
      ],
    ]);
  });

  test.each<
    [
      string,
      Pick<
        DestinationSnowplow.StructuredEventMapping,
        'label' | 'property' | 'value'
      >,
      object,
    ]
  >([
    ['label', { label: 'data.label' }, { label: 42 }],
    ['property', { property: 'data.label' }, { property: 42 }],
    ['value', { value: 'data.value' }, { value: 'abc' }],
  ])('sends a struct %s as mapped', async (field, struct, sent) => {
    const { elb, lines, of } = await flow({
      mapping: {
        button: {
          click: {
            settings: {
              struct: {
                category: { value: 'ui' },
                action: { value: 'click' },
                ...struct,
              },
            },
          },
        },
      },
    });
    const event = createEvent({
      name: 'button click',
      data: { label: 42, value: 'abc' },
    });

    await elb(event);

    expect(of('trackStructEvent')).toEqual([
      [{ category: 'ui', action: 'click', ...sent, ...dtm(event) }],
    ]);
    expect(lines).toEqual([
      [
        Level.WARN,
        expect.stringContaining(
          `Snowplow struct ${field} is no ${field === 'value' ? 'number' : 'string'}`,
        ),
        expect.objectContaining({
          code: 'mapping',
          mappingKey: `struct.${field}`,
        }),
      ],
    ]);
  });

  test('sends a page view rule its entities and the event time', async () => {
    const schema = 'iglu:com.example/page/jsonschema/1-0-0';
    const { elb, of } = await flow({
      mapping: {
        page: {
          view: {
            settings: { context: [{ schema, data: { title: 'data.title' } }] },
          },
        },
      },
    });
    const event = getEvent('page view');

    await elb(event);

    expect(of('trackPageView')).toEqual([
      [
        {
          context: [{ schema, data: { title: 'walkerOS documentation' } }],
          ...dtm(event),
        },
      ],
    ]);
  });

  test.each<[string, WalkerOS.Consent[], unknown[][]]>([
    [
      'a grant of both',
      [{ analytics: true, marketing: true }],
      [
        [
          'trackConsentAllow:snowplow',
          { ...base, consentScopes: ['analytics', 'marketing'] },
        ],
      ],
    ],
    [
      'a selection when one of both is revoked',
      [{ analytics: true, marketing: true }, { marketing: false }],
      [
        [
          'trackConsentAllow:snowplow',
          { ...base, consentScopes: ['analytics', 'marketing'] },
        ],
        [
          'trackConsentSelected:snowplow',
          { ...base, consentScopes: ['analytics'] },
        ],
      ],
    ],
  ])('records %s', async (_, commands, expected) => {
    const { elb, calls } = await flow({
      settings: { consent: { required: ['analytics', 'marketing'], ...base } },
    });
    await elb(getEvent('page view'));
    calls.length = 0;

    for (const command of commands) await elb('walker consent', command);

    expect(calls).toEqual(expected);
  });

  test('fails init without the consent record fields', async () => {
    const { elb } = await flow({
      settings: {
        consent: unsafeFixture<DestinationSnowplow.ConsentConfig>({
          required: ['analytics'],
          consentUrl: base.consentUrl,
        }),
      },
    });

    const result = await elb(getEvent('page view'));

    expect(result.failed?.snowplow?.reason).toMatchObject({
      code: 'config',
      message:
        'Snowplow settings.consent needs consentUrl, consentVersion and domainsApplied',
    });
  });

  test('warns of a consentVersion past 16 characters', async () => {
    const { elb, lines } = await flow({
      settings: {
        consent: { ...base, consentVersion: '2026-12-03-cookie-policy' },
      },
    });

    await elb(getEvent('page view'));

    expect(lines).toEqual([
      [
        Level.WARN,
        expect.stringContaining(
          'Snowplow consentVersion exceeds 16 characters',
        ),
        expect.objectContaining({
          code: 'mapping',
          mappingKey: 'consent.consentVersion',
        }),
      ],
    ]);
  });

  test('sends no consent record after a no', async () => {
    const { elb, calls } = await flow({
      settings: { consent: { required: ['analytics', 'marketing'], ...base } },
    });
    await elb(getEvent('page view'));
    calls.length = 0;

    await elb('walker consent', {
      functional: true,
      analytics: false,
      marketing: false,
    });

    expect(calls).toEqual([]);
  });

  const anonymous = [
    'enableAnonymousTracking:snowplow',
    { options: { withServerAnonymisation: true } },
  ];

  test.each<[string, boolean | undefined, WalkerOS.Consent[], unknown[][]]>([
    [
      'unset',
      undefined,
      [{ analytics: true }, { analytics: false }],
      [
        [
          'trackConsentAllow:snowplow',
          { ...base, consentScopes: ['analytics'] },
        ],
      ],
    ],
    [
      'true, after a grant',
      true,
      [{ functional: true, analytics: true }, { analytics: false }],
      [
        [
          'trackConsentAllow:snowplow',
          { ...base, consentScopes: ['analytics', 'functional'] },
        ],
        anonymous,
        [
          'trackConsentWithdrawn:snowplow',
          { ...base, consentScopes: ['functional'] },
        ],
      ],
    ],
    [
      'true, a first no',
      true,
      [{ functional: true, analytics: false }],
      [
        anonymous,
        [
          'trackConsentDeny:snowplow',
          { ...base, consentScopes: ['functional'] },
        ],
      ],
    ],
    [
      'true, a grant after a no',
      true,
      [{ functional: true, analytics: false }, { analytics: true }],
      [
        anonymous,
        [
          'trackConsentDeny:snowplow',
          { ...base, consentScopes: ['functional'] },
        ],
        ['disableAnonymousTracking:snowplow'],
        [
          'trackConsentAllow:snowplow',
          { ...base, consentScopes: ['analytics', 'functional'] },
        ],
      ],
    ],
  ])(
    'records a no only with recordDenial: %s',
    async (_, recordDenial, commands, expected) => {
      const { elb, calls } = await flow({
        settings: {
          consent: { required: ['analytics'], ...base, recordDenial },
        },
      });
      const event = getEvent('page view');
      await elb(event);
      calls.length = 0;

      for (const command of commands) await elb('walker consent', command);
      await elb(event);

      expect(calls).toEqual([
        ...expected,
        ['trackPageView:snowplow', dtm(event)],
      ]);
    },
  );

  test('reports a denial it cannot record without a granted scope', async () => {
    const { elb, calls, lines } = await flow({
      settings: {
        consent: { required: ['analytics'], ...base, recordDenial: true },
      },
    });
    await elb(getEvent('page view'));
    calls.length = 0;

    await elb('walker consent', { analytics: false });

    expect(calls).toEqual([]);
    expect(lines).toEqual([
      [
        Level.ERROR,
        expect.stringContaining(
          'Snowplow records no denial without a granted scope',
        ),
        expect.objectContaining({ code: 'not-sent' }),
      ],
    ]);
  });

  test.each<
    [string, DestinationSnowplow.ContextEntity[], unknown, [Level, string]]
  >([
    [
      'an empty user',
      [{ schema: SCHEMAS.USER, data: { id: 'user.id' } }],
      undefined,
      [
        Level.DEBUG,
        `Snowplow skipped entity ${SCHEMAS.USER}: resolved to nothing`,
      ],
    ],
    [
      'a session without playbackId',
      [
        {
          schema: MEDIA_SCHEMAS.SESSION,
          data: { mediaSessionId: 'data.playbackId' },
        },
      ],
      undefined,
      [
        Level.DEBUG,
        `Snowplow skipped entity ${MEDIA_SCHEMAS.SESSION}: resolved to nothing`,
      ],
    ],
    [
      'a cart without total_value',
      [{ schema: SCHEMAS.CART, data: { currency: 'data.currency' } }],
      [{ schema: SCHEMAS.CART, data: { currency: 'EUR' } }],
      [Level.WARN, `Snowplow entity ${SCHEMAS.CART} lacks total_value`],
    ],
    [
      'a product loop that maps nothing',
      [
        {
          schema: SCHEMAS.PRODUCT,
          data: { loop: ['nested', { map: { sku: 'data.sku' } }] },
        },
      ],
      undefined,
      [
        Level.DEBUG,
        `Snowplow skipped entity ${SCHEMAS.PRODUCT}: resolved to nothing`,
      ],
    ],
  ])('attaches %s as mapped', async (_, context, sent, [level, message]) => {
    const { elb, lines, of } = await flow(
      {
        mapping: {
          order: { complete: { name: 'transaction', settings: { context } } },
        },
      },
      Level.DEBUG,
    );

    await elb(getEvent('order complete', { user: {} }));

    const [[tracked]] = of('trackSelfDescribingEvent');
    expect(tracked).toHaveProperty('context', sent);
    expect(lines).toContainEqual([
      level,
      expect.stringContaining(message),
      expect.anything(),
    ]);
  });

  test.each<[string, SnowplowRule, string, object, boolean]>([
    [
      'list_view',
      {
        name: 'list_view',
        data: { map: { name: { value: 'Search results' } } },
      },
      SCHEMAS.ACTION,
      { type: 'list_view', name: 'Search results' },
      false,
    ],
    [
      'product_add',
      { name: 'product_add' },
      SCHEMAS.ACTION,
      { type: 'product_add' },
      true,
    ],
    [
      'percent_progress',
      {
        name: 'percent_progress',
        data: { map: { percentProgress: 'data.percent' } },
        settings: {
          snowplow: { actionSchema: MEDIA_SCHEMAS.PERCENT_PROGRESS },
        },
      },
      MEDIA_SCHEMAS.PERCENT_PROGRESS,
      { percentProgress: 25 },
      false,
    ],
  ])('action event of %s', async (_, rule, schema, data, warned) => {
    const { elb, lines, of } = await flow({
      mapping: { video: { progress: rule } },
    });
    const event = getEvent('video progress');

    await elb(event);

    expect(of('trackSelfDescribingEvent')).toEqual([
      [{ event: { schema, data }, ...dtm(event) }],
    ]);
    expect(lines).toEqual(
      warned
        ? [
            [
              Level.WARN,
              expect.stringContaining(
                'Snowplow action type is outside the action schema',
              ),
              expect.objectContaining({ code: 'mapping', mappingKey: 'name' }),
            ],
          ]
        : [],
    );
  });
});
