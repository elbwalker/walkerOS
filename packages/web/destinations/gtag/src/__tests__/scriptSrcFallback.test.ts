import type { Logger } from '@walkeros/core';
import { startFlow } from '@walkeros/collector';
import { clone, getEvent, Level } from '@walkeros/core';
import { destinationGtag } from '..';
import { examples } from '../dev';

describe('gtag.js first-party fallback', () => {
  beforeEach(() => {
    // The fallback follows the script's error event on real timers.
    jest.useRealTimers();
  });

  it('reports the googletagmanager.com fallback once at WARN', async () => {
    const scriptSrc = 'https://tags.example.com/path/';
    const warns: Array<[string, unknown]> = [];
    const handler: Logger.Handler = (level, message, context) => {
      if (level === Level.WARN) warns.push([message, context]);
    };
    const env = clone(examples.env.push);
    env.window.gtag = jest.fn();
    const { elb } = await startFlow({
      logger: { level: 'WARN', handler },
      destinations: {
        gtag: {
          code: { ...destinationGtag, env },
          config: {
            loadScript: true,
            settings: { ga4: { measurementId: 'G-FALLBACK', scriptSrc } },
          },
        },
      },
    });

    // The first push starts the destination, which loads gtag.js from scriptSrc
    await elb(getEvent('page view'));
    document
      .querySelector(`script[src="${scriptSrc}"]`)
      ?.dispatchEvent(new Event('error'));
    await new Promise((resolve) => setTimeout(resolve, 0));

    const first = await elb(getEvent('page view'));
    const second = await elb(getEvent('page view'));

    expect(first.ok).toBe(true);
    expect(second.ok).toBe(true);
    expect(warns).toEqual([
      [
        expect.stringMatching(
          /^gtag\.js did not load from ga4\.scriptSrc; it loads from googletagmanager\.com/,
        ),
        expect.objectContaining({ code: 'vendor-not-loaded' }),
      ],
    ]);
  });
});
