import type { Logger, WalkerOS } from '@walkeros/core';
import { startFlow } from '@walkeros/collector';
import { getEvent } from '@walkeros/core';
import { destinationGtag, resetConsentState } from '../index';
import type { Config, Env } from '../types';

const SWITCH = 'ga-disable-G-X';
const OFF =
  'GA4 is switched off while consent is denied: Google does not send this event';
const YES = { marketing: true };
const NO = { marketing: false };

const ga4 = { measurementId: 'G-X' };

/** An event that passes the gate with its own consent. */
const held = () => getEvent('product view', { consent: YES });

/** A page with one gtag destination per config, and what reached the page. */
async function page(configs: Config[], own = false) {
  const updates: unknown[][] = [];
  const reports: unknown[] = [];
  const window: Env['window'] & Record<string, unknown> = {
    dataLayer: [],
    gtag: (...args: unknown[]) => {
      if (args[1] === 'update') updates.push([window[SWITCH], args[2]]);
    },
    ...(own && { [SWITCH]: true }),
  };
  const handler: Logger.Handler = (_level, message, context) => {
    if (message === OFF) reports.push(context);
  };
  const { elb } = await startFlow({ logger: { handler } });
  for (const [i, config] of configs.entries())
    await elb('walker destination', {
      code: { ...destinationGtag, env: { window } },
      config: { id: `gtag${i}`, loadScript: false, ...config },
    });

  return {
    elb,
    window,
    updates,
    reports,
    /** The off switch after each consent command. */
    async consent(...commands: WalkerOS.Consent[]) {
      const states: unknown[] = [];
      for (const command of commands) {
        await elb('walker consent', command);
        states.push(window[SWITCH]);
      }
      return states;
    },
  };
}

describe('GA4 off switch on a consent withdrawal', () => {
  beforeEach(() => {
    resetConsentState();
  });

  it.each<[string, Config, WalkerOS.Consent[], unknown[]]>([
    [
      'is set with consent mode off',
      { consent: YES, settings: { ga4, como: false } },
      [YES, NO, YES],
      [undefined, true, false],
    ],
    [
      'waits until no required key is granted',
      { consent: { analytics: true, marketing: true }, settings: { ga4 } },
      [{ analytics: true, marketing: true }, NO, { analytics: false }],
      [undefined, undefined, true],
    ],
    [
      'ignores a key the destination does not require',
      { consent: YES, settings: { ga4 } },
      [YES, { functional: false }, NO, { functional: true }],
      [undefined, undefined, true, true],
    ],
    [
      'is left alone by a denial before the destination started',
      { consent: YES, settings: { ga4 } },
      [NO, YES],
      [undefined, undefined],
    ],
    [
      'is left alone without a required consent',
      { settings: { ga4 } },
      [YES, NO],
      [undefined, undefined],
    ],
    [
      'is left alone in advanced consent mode',
      { consent: YES, settings: { ga4, como_advanced: true } },
      [YES, NO],
      [undefined, undefined],
    ],
    [
      'is left alone for a property another tag manager configures',
      { consent: YES, settings: { ga4: { ...ga4, init: false } } },
      [YES, NO],
      [undefined, undefined],
    ],
  ])('%s', async (_, config, commands, expected) => {
    const { consent } = await page([config]);
    expect(await consent(...commands)).toEqual(expected);
  });

  it('stays as the page set it', async () => {
    const { consent } = await page([{ consent: YES, settings: { ga4 } }], true);
    expect(await consent(YES, NO, YES)).toEqual([true, true, true]);
  });

  it('changes before the consent update', async () => {
    const { consent, updates } = await page([
      { consent: YES, settings: { ga4, como: { marketing: 'ad_storage' } } },
    ]);
    await consent(YES, NO, YES);
    expect(updates).toEqual([
      [undefined, { ad_storage: 'granted' }],
      [true, { ad_storage: 'denied' }],
      [false, { ad_storage: 'granted' }],
    ]);
  });

  it('reports an event that passes the gate while it is on', async () => {
    const { elb, consent, reports } = await page([
      { consent: YES, settings: { ga4 } },
    ]);
    await consent(YES);
    await elb(held());
    expect(reports).toEqual([]);
    await consent(NO);
    await elb(held());
    expect(reports).toEqual([
      expect.objectContaining({ code: 'not-sent', event: 'product view' }),
    ]);
  });

  it.each([
    ['sent before a withdrawal', YES, NO, 0],
    ['dropped before a grant', NO, YES, 1],
  ])(
    'reports by the switch as Google took the event: %s',
    async (_, before, during, reported) => {
      const { elb, consent, reports, window } = await page([
        { consent: YES, settings: { ga4 } },
      ]);
      await consent(before);
      // The consent changes while the event call is still open
      window.gtag = (...args: unknown[]) =>
        args[0] === 'event' ? elb('walker consent', during) : undefined;
      await elb(held());
      expect(window[SWITCH] === true).toBe(during === NO);
      expect(reports).toHaveLength(reported);
    },
  );

  it('reports no event of a silent rule', async () => {
    const { elb, consent, reports } = await page([
      {
        consent: YES,
        settings: { ga4 },
        mapping: { product: { view: { silent: true } } },
      },
    ]);
    await consent(YES, NO);
    await elb(held());
    expect(reports).toEqual([]);
  });

  it('is left alone while the required key has no answer', async () => {
    const { elb, consent } = await page([{ consent: YES, settings: { ga4 } }]);
    await elb(held());
    expect(await consent({ functional: true })).toEqual([undefined]);
  });

  it.each([
    ['analytics', 'marketing'],
    ['marketing', 'analytics'],
  ])(
    'stays on while one destination of the property is withdrawn: %s, %s',
    async (...keys) => {
      const { consent } = await page(
        keys.map((key) => ({ consent: { [key]: true }, settings: { ga4 } })),
      );
      expect(
        await consent(
          { analytics: true, marketing: true },
          { analytics: false, marketing: false },
          { analytics: true },
          { analytics: false, marketing: true },
          { analytics: true },
        ),
      ).toEqual([undefined, true, true, true, false]);
    },
  );
});
