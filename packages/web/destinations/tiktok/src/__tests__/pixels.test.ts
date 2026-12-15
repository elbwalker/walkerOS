import { startFlow } from '@walkeros/collector';
import { getEvent } from '@walkeros/core';
import { mockScriptDocument } from '@walkeros/web-core/dev';
import { destinationTikTok } from '..';
import { setup } from '../setup';
import type { Env, TTQStub } from '../types';

/**
 * One page's ttq as TikTok documents it: `ttq.track` and `ttq.identify`
 * report to every loaded pixel, `ttq.instance(id)` to that pixel only.
 */
function pageEnv() {
  const reports: Record<string, unknown[][]> = {};
  const pixels: string[] = [];
  const reportTo =
    (ids: () => string[], method: string) =>
    (...args: unknown[]): void => {
      for (const id of ids()) (reports[id] ||= []).push([method, ...args]);
    };
  const noop = () => {};
  const env: Env = {
    window: {
      ttq: Object.assign(() => {}, {
        load: (id: string) => {
          pixels.push(id);
        },
        page: noop,
        track: reportTo(() => pixels, 'track'),
        identify: reportTo(() => pixels, 'identify'),
        instance: (id: string) => ({
          track: reportTo(() => [id], 'track'),
          identify: reportTo(() => [id], 'identify'),
        }),
        enableCookie: noop,
        disableCookie: noop,
      }),
    },
    document: mockScriptDocument(),
  };
  return { env, reports };
}

describe('tiktok pixels', () => {
  it('two destinations with two accounts each send only to their own', async () => {
    const { env, reports } = pageEnv();
    const { elb } = await startFlow({
      destinations: {
        a: {
          code: { ...destinationTikTok, env },
          config: {
            settings: {
              apiKey: 'PIXEL_A',
              identify: { map: { external_id: 'user.id' } },
            },
            mapping: { product: { view: { name: 'ViewContent' } } },
          },
        },
        b: {
          code: { ...destinationTikTok, env },
          config: { settings: { apiKey: 'PIXEL_B' } },
        },
      },
    });

    expect((await elb(getEvent('product view', { id: 'e1' }))).ok).toBe(true);
    expect(reports).toEqual({
      PIXEL_A: [
        ['identify', { external_id: 'us3r' }],
        ['track', 'ViewContent', {}, { event_id: 'e1' }],
      ],
      PIXEL_B: [['track', 'product view', {}, { event_id: 'e1' }]],
    });
  });

  it('the stub queues an instance call under its own pixel', () => {
    const page: { ttq?: TTQStub } = {};
    setup({ window: page });

    page.ttq?.instance('PIXEL_A').track('ViewContent', {}, { event_id: 'e1' });
    page.ttq?.instance('PIXEL_B').identify({ external_id: 'us3r' });

    expect(page.ttq?._i).toEqual({
      PIXEL_A: [['track', 'ViewContent', {}, { event_id: 'e1' }]],
      PIXEL_B: [['identify', { external_id: 'us3r' }]],
    });
  });
});
