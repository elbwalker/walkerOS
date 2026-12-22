/**
 * Pinterest destination — init test.
 *
 * The step-examples runner filters out `load` and `page` commands. This
 * dedicated test asserts that init fires them in the right order and with
 * the right arguments, and handles the pageview + missing-apiKey paths.
 */

import { startFlow } from '@walkeros/collector';
import { runExamples } from '@walkeros/collector/dev';
import { clone, getEvent } from '@walkeros/core';
import { mockScriptDocument, page } from '@walkeros/web-core/dev';
import { destinationPinterest } from '..';
import { examples } from '../dev';
import type { Env, Pintrk, Settings } from '../types';

function spy(env: Env): unknown[][] {
  const calls: unknown[][] = [];
  const fn: Pintrk = Object.assign(
    (...args: unknown[]) => {
      calls.push(args);
    },
    { queue: [], version: '3.0' },
  );
  env.window.pintrk = fn;
  return calls;
}

describe('pinterest destination — init', () => {
  it('fires pintrk("load", tagId) then pintrk("page") when pageview is true (default)', async () => {
    const env = clone(examples.env.push);
    const calls = spy(env);

    const dest = jest.requireActual('../').default;
    const { elb } = await startFlow();

    await elb('walker destination', {
      code: { ...dest, env },
      config: {
        settings: { apiKey: '2612345678901' },
      },
    });
    // Init fires lazily on first push, so trigger a no-op event.
    await elb('walker run');

    expect(calls).toEqual([['load', '2612345678901'], ['page']]);
  });

  it('skips pintrk("page") when pageview is false', async () => {
    const env = clone(examples.env.push);
    const calls = spy(env);

    const dest = jest.requireActual('../').default;
    const { elb } = await startFlow();

    await elb('walker destination', {
      code: { ...dest, env },
      config: {
        settings: {
          apiKey: '2612345678901',
          pageview: false,
        },
      },
    });
    await elb('walker run');

    expect(calls).toEqual([['load', '2612345678901']]);
  });

  it('fails the init of a second destination with another tag id with config and keeps the first delivering', async () => {
    const env: Env = { window: {}, document: mockScriptDocument() };
    const calls = spy(env);
    const destination = (apiKey: string) => ({
      code: { ...destinationPinterest, env },
      config: { settings: { apiKey, pageview: false } },
    });
    const { elb } = await startFlow({
      destinations: {
        first: destination('2612345678901'),
        second: destination('2612345678902'),
      },
    });

    const result = await elb(getEvent('page view', { id: 'ev-1' }));

    expect(Object.keys(result.done ?? {})).toEqual(['first']);
    expect(result.failed?.second?.reason).toMatchObject({
      code: 'config',
      message:
        'pinterest already runs on this page for 2612345678901, not 2612345678902',
    });
    expect(calls).toEqual([
      ['load', '2612345678901'],
      ['track', 'page view', expect.objectContaining({ event_id: 'ev-1' })],
    ]);
  });

  it('throws a config error when apiKey is missing', async () => {
    const dest = jest.requireActual('../').default;
    const env = clone(examples.env.push);
    await expect(
      dest.init({
        config: { settings: {} },
        env,
      }),
    ).rejects.toMatchObject({ code: 'config' });
  });
});

describe('pinterest destination: privacy options at init', () => {
  const tagId = '2612345678901';
  const ldp = {
    st: '4b650e5c4785025dee7bd65e3c5c527356717d7a1c0bfef5b4ada8ca1e9cbe17',
    country: '9b202ecbc6d45c6d8901d989a918878397a3eb9d00e8f48022fc051b19d21a1d',
  };

  it.each<[string, Partial<Settings>, unknown[][]]>([
    [
      'loadOptions',
      { loadOptions: { fp_cookie: false, fp_localStorage: false } },
      [['load', tagId, { fp_cookie: false, fp_localStorage: false }], ['page']],
    ],
    [
      'ldp',
      { ldp },
      [['load', tagId], ['set', { opt_out_type: 'LDP', ...ldp }], ['page']],
    ],
  ])('sends %s before the page call', async (_, settings, expected) => {
    const env = clone(examples.env.push);
    const calls = spy(env);
    const { elb } = await startFlow({
      destinations: {
        pinterest: {
          code: { ...destinationPinterest, env },
          config: { settings: { apiKey: tagId, ...settings } },
        },
      },
    });

    await elb('walker run');

    expect(calls).toEqual(expected);
  });

  it('runs the public init example initPrivacyOptions', async () => {
    await runExamples(
      'destination',
      destinationPinterest,
      { initPrivacyOptions: examples.step.initPrivacyOptions },
      {
        settings: { apiKey: tagId },
        env: { push: examples.env.push, simulation: examples.env.simulation },
        page,
      },
    );
  });

  it.each([
    ['ldp', 'yes', 'Pinterest ldp is not an object of strings st and country'],
  ])('refuses %s at init', async (key, value, message) => {
    const env = clone(examples.env.push);
    const calls = spy(env);
    const { elb } = await startFlow({
      destinations: {
        pinterest: {
          code: { ...destinationPinterest, env },
          config: { settings: { apiKey: tagId, [key]: value } },
        },
      },
    });

    const result = await elb(getEvent('product view'));

    expect(result.failed?.pinterest?.reason).toMatchObject({
      code: 'config',
      message,
    });
    expect(calls).toEqual([]);
  });
});
