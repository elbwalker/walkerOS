import type { Flow, StandardEventName } from '@walkeros/core';
import path from 'path';
import { startFlow } from '@walkeros/collector';
import { conformance, runExamples } from '@walkeros/collector/dev';
import { clone, createLogger, recordEnv } from '@walkeros/core';
import { applyExample, expectSimulationResolves } from '@walkeros/core/dev';
import { page } from '@walkeros/web-core/dev';
import type { Config, Settings } from '../types';
import { destinationGtag, resetConsentState } from '..';
import { examples, schemas } from '../dev';
import { SettingsSchema } from '../schemas';

const CLAIMS: StandardEventName[] = [
  'page view',
  'product view',
  'product add',
  'order complete',
];

const GA4 = {
  ga4: { measurementId: 'G-XXXXXXXXXX', pageview: false },
} satisfies Settings;
const ADS = {
  ads: { conversionId: 'AW-123456789', currency: 'EUR' },
} satisfies Settings;
const FLOODLIGHT = {
  floodlight: { advertiserId: 'DC-1234567' },
} satisfies Settings;
const GTM = { gtm: { containerId: 'GTM-XXXXXXX' } } satisfies Settings;

const env = { push: examples.env.push, simulation: examples.env.simulation };

/** Only Date is frozen (gtm.js stamps the time); timers stay real. */
const PIN_DATE_ONLY: Parameters<typeof jest.useFakeTimers>[0] = {
  now: 1700000000000,
  doNotFake: [
    'hrtime',
    'nextTick',
    'performance',
    'queueMicrotask',
    'requestAnimationFrame',
    'cancelAnimationFrame',
    'requestIdleCallback',
    'cancelIdleCallback',
    'setImmediate',
    'clearImmediate',
    'setInterval',
    'clearInterval',
    'setTimeout',
    'clearTimeout',
  ],
};

// Init examples run below, the rest by the tool settings they need.
const {
  ga4Init,
  privacyInit,
  adsInit,
  floodlightInit,
  gtmInit,
  ga4OnlyRuleWithAds,
  consentModeV2,
  consentRevoke,
  googleAdsConversion,
  googleAdsTwoLabels,
  googleAdsCartData,
  adsEnhancedConversions,
  floodlightPageView,
  floodlightSale,
  floodlightSaleFromDataLayer,
  floodlightSeveralActivities,
  floodlightPerSession,
  floodlightEnhancedConversions,
  floodlightUnmapped,
  gtmDataLayerPush,
  multipleToolsSimultaneous,
  ...ga4Events
} = examples.step;

describe('gtag conformance', () => {
  beforeEach(() => {
    resetConsentState();
    jest.useRealTimers();
  });

  // Google Ads converts only for a labelled rule, so on these settings each
  // example sends what its own settings add.
  it('conforms', async () => {
    jest.useFakeTimers(PIN_DATE_ONLY);
    await conformance('destination', destinationGtag, {
      profile: 'vendor-global',
      page,
      examples: examples.step,
      schema: schemas.settings,
      settings: { ads: { conversionId: 'AW-123456789' } },
      env,
      root: path.join(__dirname, '..', '..'),
      withoutMinimal:
        'one package with one export serves five pages (index, GA4, Ads, Floodlight, GTM): one minimal example cannot serve them all',
    });
  });

  it('maps the claimed standard events to GA4', async () => {
    await runExamples('destination', destinationGtag, ga4Events, {
      settings: GA4,
      env,
      page,
      claims: CLAIMS,
    });
  });

  // One run each: Consent Mode keeps its default state per page.
  it.each<[string, Record<string, unknown>, Flow.StepExamples]>([
    ['consent mode', GA4, { consentModeV2 }],
    ['consent revoke', GA4, { consentRevoke }],
    [
      'Google Ads',
      ADS,
      { googleAdsConversion, googleAdsTwoLabels, googleAdsCartData },
    ],
    [
      'enhanced conversions',
      {
        ads: {
          ...ADS.ads,
          enhancedConversions: {
            email: 'user.email',
            phone_number: 'user.phone',
          },
        },
      },
      { adsEnhancedConversions },
    ],
    [
      'Floodlight',
      FLOODLIGHT,
      {
        floodlightPageView,
        floodlightSale,
        floodlightSaleFromDataLayer,
        floodlightSeveralActivities,
        floodlightPerSession,
        floodlightEnhancedConversions,
        floodlightUnmapped,
      },
    ],
    ['GTM', GTM, { gtmDataLayerPush }],
    ['GA4 and Ads', { ...GA4, ...ADS }, { ga4OnlyRuleWithAds }],
    ['all tools', { ...GA4, ...ADS, ...GTM }, { multipleToolsSimultaneous }],
  ])('runs the %s examples', async (_, settings, group) => {
    await runExamples('destination', destinationGtag, group, {
      settings,
      env,
      page,
    });
  });

  it('declares simulation paths that resolve', () =>
    expectSimulationResolves(examples.env));
});

// The runner keeps init calls out of every out, so the init examples run here.
describe('gtag init examples', () => {
  beforeEach(() => {
    resetConsentState();
    jest.useFakeTimers();
    jest.setSystemTime(1700000000000);
  });

  afterEach(() => {
    jest.useRealTimers();
  });

  it.each<[string, Flow.StepExample, Config]>([
    ['ga4Init', ga4Init, { settings: GA4 }],
    [
      'privacyInit',
      privacyInit,
      {
        settings: { ...GA4, ads_data_redaction: true, url_passthrough: true },
      },
    ],
    ['adsInit', adsInit, { settings: ADS }],
    ['floodlightInit', floodlightInit, { settings: FLOODLIGHT }],
    ['gtmInit', gtmInit, { loadScript: true, settings: GTM }],
  ])('%s', async (_, example, config) => {
    const own = applyExample(example);
    expect({ ...own.config, settings: own.settings }).toEqual(config);
    expect(SettingsSchema.safeParse(config.settings).error).toBeUndefined();

    const recorded = recordEnv(
      clone(examples.env.push),
      examples.env.simulation,
    );
    const { collector } = await startFlow();
    await destinationGtag.init?.({
      id: 'gtag',
      config,
      env: recorded.env,
      logger: createLogger(),
      collector,
    });

    expect(recorded.calls.map(({ fn, args }) => [fn, ...args])).toEqual(
      example.out,
    );
  });
});
