import { startFlow } from '@walkeros/collector';
import { getEvent } from '@walkeros/core';
import { VENDOR_SCRIPT_MARKER } from '@walkeros/web-core';
import { destinationTikTok } from '..';
import { examples } from '../dev';
import type { TTQStub } from '../types';

const PIXEL = String(examples.minimal.settings.apiKey);

/**
 * TikTok's base code, verbatim as its Pixel docs give it (read 2026-11-27,
 * https://business-api.tiktok.com/portal/docs?id=1739585702922241; the
 * facts version-used and sdk-loader-global in vendor.json quote it).
 */
const BASE_CODE = `!function (w, d, t) {
  w.TiktokAnalyticsObject=t;var ttq=w[t]=w[t]||[];ttq.methods=["page","track","identify","instances","debug","on","off","once","ready","alias","group","enableCookie","disableCookie"],ttq.setAndDefer=function(t,e){t[e]=function(){t.push([e].concat(Array.prototype.slice.call(arguments,0)))}};for(var i=0;i<ttq.methods.length;i++)ttq.setAndDefer(ttq,ttq.methods[i]);ttq.instance=function(t){for(var e=ttq._i[t]||[],n=0;n<ttq.methods.length;n++)ttq.setAndDefer(e,ttq.methods[n]);return e},ttq.load=function(e,n){var i="https://analytics.tiktok.com/i18n/pixel/events.js";ttq._i=ttq._i||{},ttq._i[e]=[],ttq._i[e]._u=i,ttq._t=ttq._t||{},ttq._t[e]=+new Date,ttq._o=ttq._o||{},ttq._o[e]=n||{};var o=document.createElement("script");o.type="text/javascript",o.async=!0,o.src=i+"?sdkid="+e+"&lib="+t;var a=document.getElementsByTagName("script")[0];a.parentNode.insertBefore(o,a)};

//Part 2
  ttq.load('YOUR PIXEL ID WILL BE LOCATED HERE');
  ttq.page();
}(window, document, 'ttq');`;

/** A page that runs TikTok's base code for its own pixel, in its own script tag. */
function pageWithBaseCode(pixelId: string): void {
  document.head.append(document.createElement('script'));
  new Function(
    BASE_CODE.replace('YOUR PIXEL ID WILL BE LOCATED HERE', pixelId),
  )();
}

const loaders = () =>
  Array.from(document.querySelectorAll('script[src]'), (script) =>
    script.getAttribute('src'),
  ).sort();
const loader = (pixelId: string) =>
  `https://analytics.tiktok.com/i18n/pixel/events.js?sdkid=${pixelId}&lib=ttq`;
const marked = () =>
  document.querySelectorAll(`script[${VENDOR_SCRIPT_MARKER}]`).length;

const quickStart = (settings = examples.minimal.settings) =>
  startFlow({
    destinations: {
      tiktok: { code: destinationTikTok, config: { settings } },
    },
  });

describe('tiktok start', () => {
  afterEach(() => {
    delete window.ttq;
    delete window.TiktokAnalyticsObject;
    document.querySelectorAll('script').forEach((script) => script.remove());
  });

  it("starts without TikTok's base code and tracks through the instance of settings.apiKey", async () => {
    const { elb } = await startFlow({
      destinations: {
        tiktok: {
          code: destinationTikTok,
          config: { settings: examples.minimal.settings },
        },
      },
    });

    const result = await elb(
      getEvent('product view', { id: '0123456789abcdef' }),
    );

    expect(result.failed).toBeUndefined();
    expect(result.ok).toBe(true);
    expect(window.TiktokAnalyticsObject).toBe('ttq');
    const ttq = window.ttq as TTQStub;
    expect([...ttq]).toEqual([]);
    expect([...ttq._i.C4A1B2C3D4E5F6A7B8C9]).toEqual([
      ['track', 'product view', {}, { event_id: '0123456789abcdef' }],
    ]);
    expect(ttq._o).toEqual({
      C4A1B2C3D4E5F6A7B8C9: { historyObserver: false },
    });
    const scripts = document.querySelectorAll<HTMLScriptElement>(
      `script[${VENDOR_SCRIPT_MARKER}]`,
    );
    expect(Array.from(scripts, (script) => script.src)).toEqual([
      'https://analytics.tiktok.com/i18n/pixel/events.js?sdkid=C4A1B2C3D4E5F6A7B8C9&lib=ttq',
    ]);
  });

  it("adds no loader to TikTok's base code that loaded the pixel and keeps its queue", async () => {
    pageWithBaseCode(PIXEL);
    const ttq = window.ttq as TTQStub;
    const queue = ttq._i[PIXEL];
    const { elb } = await quickStart();

    const result = await elb(
      getEvent('product view', { id: '0123456789abcdef' }),
    );

    expect(result.failed).toBeUndefined();
    expect(loaders()).toEqual([loader(PIXEL)]);
    expect(marked()).toBe(0);
    // The base code's ttq.page() queues on ttq itself, the pixel's calls in
    // the queue the page's load made.
    expect([...ttq]).toEqual([['page']]);
    expect(ttq._i[PIXEL]).toBe(queue);
    expect([...queue]).toEqual([
      ['track', 'product view', {}, { event_id: '0123456789abcdef' }],
    ]);
  });

  it("loads its pixel through TikTok's base code that loaded another one", async () => {
    pageWithBaseCode('D1E2F3A4B5C6D7E8F9A0');
    const { elb } = await quickStart();

    const result = await elb(
      getEvent('product view', { id: '0123456789abcdef' }),
    );

    expect(result.failed).toBeUndefined();
    expect(loaders()).toEqual(
      [loader(PIXEL), loader('D1E2F3A4B5C6D7E8F9A0')].sort(),
    );
    expect(marked()).toBe(0);
    expect([...(window.ttq as TTQStub)._i[PIXEL]]).toEqual([
      ['track', 'product view', {}, { event_id: '0123456789abcdef' }],
    ]);
  });

  it("queues TikTok's consent mode on a base code without its consent methods", async () => {
    pageWithBaseCode(PIXEL);
    const { elb } = await startFlow({
      destinations: {
        tiktok: {
          code: destinationTikTok,
          config: {
            consent: { marketing: true },
            settings: examples.minimal.settings,
          },
        },
      },
    });

    await elb('walker consent', { marketing: true });
    await elb('walker consent', { marketing: false });

    const { ttq } = window;
    expect(Array.isArray(ttq) ? [...ttq] : ttq).toEqual([
      ['page'],
      ['grantConsent'],
      ['holdConsent'],
    ]);
  });

  it('fails init with config for load settings the page loaded its pixel without', async () => {
    pageWithBaseCode(PIXEL);
    const { elb } = await quickStart({
      ...examples.minimal.settings,
      limited_data_use: true,
    });

    const result = await elb(getEvent('product view'));

    expect(result.failed?.tiktok?.reason).toMatchObject({
      code: 'config',
      message:
        'TikTok pixel loaded already without the settings limited_data_use: set them in the ttq.load that loads it',
    });
    expect((window.ttq as TTQStub)._o).toEqual({ [PIXEL]: {} });
  });

  it('sends to its own pixel beside another walkerOS bundle that installed the queue', async () => {
    // Another bundle on the page: its own copy of the destination's modules
    let other = destinationTikTok;
    jest.isolateModules(() => {
      ({ destinationTikTok: other } = jest.requireActual<{
        destinationTikTok: typeof destinationTikTok;
      }>('..'));
    });
    expect(other).not.toBe(destinationTikTok);
    const first = await startFlow({
      destinations: {
        tiktok: {
          code: other,
          config: { settings: { apiKey: 'D1E2F3A4B5C6D7E8F9A0' } },
        },
      },
    });
    await first.elb(getEvent('product view', { id: 'aaaaaaaaaaaaaaaa' }));
    const { elb } = await quickStart();

    const result = await elb(
      getEvent('product view', { id: '0123456789abcdef' }),
    );

    expect(result.failed).toBeUndefined();
    expect(loaders()).toEqual(
      [loader(PIXEL), loader('D1E2F3A4B5C6D7E8F9A0')].sort(),
    );
    expect(marked()).toBe(2);
    expect([...(window.ttq as TTQStub)._i[PIXEL]]).toEqual([
      ['track', 'product view', {}, { event_id: '0123456789abcdef' }],
    ]);
  });

  it("keeps its queued calls when TikTok's base code for its pixel runs after it", async () => {
    const { elb } = await quickStart({
      ...examples.minimal.settings,
      identify: { map: { external_id: { value: 'us3r' } } },
    });
    await elb(getEvent('product view', { id: '0123456789abcdef' }));
    // A tag manager fires the page's base code before events.js ran
    pageWithBaseCode(PIXEL);

    const result = await elb(
      getEvent('product view', { id: 'fedcba9876543210' }),
    );

    expect(result.failed).toBeUndefined();
    const ttq = window.ttq as TTQStub;
    expect([...ttq]).toEqual([['page']]);
    expect([...ttq._i[PIXEL]]).toEqual([
      ['identify', { external_id: 'us3r' }],
      ['track', 'product view', {}, { event_id: '0123456789abcdef' }],
      ['track', 'product view', {}, { event_id: 'fedcba9876543210' }],
    ]);
  });

  it("inserts TikTok's loader once for a pixel another script loads on its queue", async () => {
    const other = 'D1E2F3A4B5C6D7E8F9A0';
    const first = await quickStart();
    await first.elb(getEvent('product view', { id: 'aaaaaaaaaaaaaaaa' }));
    const ttq = window.ttq as TTQStub;

    ttq.load(other);
    ttq.load(other);

    expect(loaders()).toEqual([loader(PIXEL), loader(other)].sort());
    // A destination for that pixel takes the page's loader, adds none
    const { elb } = await quickStart({ apiKey: other });
    const result = await elb(
      getEvent('product view', { id: '0123456789abcdef' }),
    );
    expect(result.failed).toBeUndefined();
    expect(loaders()).toEqual([loader(PIXEL), loader(other)].sort());
    expect(marked()).toBe(1);
  });

  it('inserts no loader on its own queue with loadScript false', async () => {
    const { elb } = await startFlow({
      destinations: {
        tiktok: {
          code: destinationTikTok,
          config: { loadScript: false, settings: examples.minimal.settings },
        },
      },
    });

    const result = await elb(
      getEvent('product view', { id: '0123456789abcdef' }),
    );

    expect(result.failed).toBeUndefined();
    expect(loaders()).toEqual([]);
    expect((window.ttq as TTQStub)._o).toEqual({
      [PIXEL]: { historyObserver: false },
    });
  });

  it('loads no pixel again whose loader is on the page while ttq._o lacks it', async () => {
    pageWithBaseCode(PIXEL);
    const ttq = window.ttq as TTQStub;
    // A loaded Pixel library may no longer keep _o
    delete ttq._o[PIXEL];
    const load = jest.spyOn(ttq, 'load');
    const { elb } = await quickStart();

    const result = await elb(
      getEvent('product view', { id: '0123456789abcdef' }),
    );

    expect(result.failed).toBeUndefined();
    expect(load).not.toHaveBeenCalled();
    expect(loaders()).toEqual([loader(PIXEL)]);
    expect(marked()).toBe(0);
  });
});
