import type { Logger, Mapping as WalkerOSMapping } from '@walkeros/core';
import { startFlow } from '@walkeros/collector';
import { getEvent, Level } from '@walkeros/core';
import { destinationOptimizely } from '..';
import { examples } from '../dev';
import type { Env, Mapping, Settings } from '../types';

/** A flow whose Optimizely client records its calls, with the lines written. */
async function setup(
  settings: Partial<Settings>,
  rule?: WalkerOSMapping.Rule<Mapping>,
) {
  const sdk = examples.env.push.optimizely;
  if (!sdk) throw new Error('examples env has no optimizely');
  const calls: unknown[][] = [];
  const lines: Array<[Logger.Level, string, Logger.LogContext]> = [];
  const env: Env = {
    optimizely: {
      ...sdk,
      createInstance: () => ({
        onReady: () => Promise.resolve({ success: true }),
        createUserContext: (userId, attributes) => {
          calls.push(['createUserContext', userId, attributes]);
          return {
            trackEvent: (eventKey, eventTags) => {
              calls.push(['trackEvent', eventKey, eventTags]);
            },
            setAttribute: (key, value) => {
              calls.push(['setAttribute', key, value]);
            },
          };
        },
        close: () => undefined,
      }),
    },
  };
  const { elb } = await startFlow({
    logger: {
      level: 'DEBUG',
      handler: (level, message, context) => {
        lines.push([level, message, context]);
      },
    },
    destinations: {
      optimizely: {
        code: { ...destinationOptimizely, env },
        config: {
          settings: { sdkKey: 'key', userId: 'user.id', ...settings },
          ...(rule && { mapping: { order: { complete: rule } } }),
        },
      },
    },
  });
  return { elb, calls, lines };
}

describe('optimizely push', () => {
  it('sets a destination attribute that changed for the same user', async () => {
    const { elb, calls } = await setup({
      attributes: { map: { plan: 'globals.plan' } },
    });

    for (const plan of ['free', 'premium', 'premium'])
      await elb(getEvent('page view', { globals: { plan } }));

    expect(calls).toEqual([
      ['createUserContext', 'us3r', { plan: 'free' }],
      ['trackEvent', 'page view', {}],
      ['setAttribute', 'plan', 'premium'],
      ['trackEvent', 'page view', {}],
      ['trackEvent', 'page view', {}],
    ]);
  });

  it('starts a context without an attribute that stops resolving', async () => {
    const plan = { key: 'globals.plan', consent: { marketing: true } };
    const { elb, calls } = await setup({
      attributes: { map: { plan, lang: 'globals.lang' } },
    });

    for (const consent of [{ marketing: true }, {}, {}])
      await elb(
        getEvent('page view', {
          consent,
          globals: { plan: 'pro', lang: 'de' },
        }),
      );

    expect(calls).toEqual([
      ['createUserContext', 'us3r', { plan: 'pro', lang: 'de' }],
      ['trackEvent', 'page view', {}],
      ['createUserContext', 'us3r', { lang: 'de' }],
      ['trackEvent', 'page view', {}],
      ['trackEvent', 'page view', {}],
    ]);
  });

  it('sends a number as the user id in text', async () => {
    const { elb, calls } = await setup({ userId: { value: 12345 } });

    expect((await elb(getEvent('page view'))).ok).toBe(true);

    expect(calls).toEqual([
      ['createUserContext', '12345', undefined],
      ['trackEvent', 'page view', {}],
    ]);
  });

  it('sends a revenue past its type as mapped, with one WARN naming it', async () => {
    const { elb, calls, lines } = await setup(
      {},
      { settings: { revenue: { value: '7281' } } },
    );

    const result = await elb(getEvent('order complete'));

    expect(result.ok).toBe(true);
    expect(calls).toContainEqual([
      'trackEvent',
      'order complete',
      { revenue: '7281' },
    ]);
    expect(
      lines
        .filter(([level]) => level === Level.WARN)
        .map(([, message, context]) => [message, context]),
    ).toEqual([
      [
        expect.stringContaining(
          'Optimizely sends mapped values past its documented types',
        ),
        expect.objectContaining({ code: 'mapping', mappingKey: 'revenue' }),
      ],
    ]);
  });

  it('fails an event whose eventTags are no object, before any call', async () => {
    const { elb, calls } = await setup(
      {},
      { settings: { eventTags: { value: 'x' } } },
    );

    const result = await elb(getEvent('order complete'));

    expect(result.failed?.optimizely?.reason).toMatchObject({
      code: 'mapping',
      retryable: false,
    });
    expect(calls).toEqual([]);
  });
});
