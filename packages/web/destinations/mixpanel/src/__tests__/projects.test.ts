import { startFlow } from '@walkeros/collector';
import { getEvent } from '@walkeros/core';
import { mockScriptDocument } from '@walkeros/web-core/dev';
import { destinationMixpanel } from '..';
import { examples } from '../dev';
import type { Env, MixpanelSDK, Settings } from '../types';

/**
 * One page's mixpanel-browser as its source has it: the main instance keeps
 * the token of its first init and ignores a later init without a name; init
 * with a name creates that instance once and returns it.
 */
function pageEnv() {
  const base = examples.env.push.mixpanel;
  if (!base) throw new Error('examples.env.push.mixpanel missing');
  const reports: Record<string, unknown[][]> = {};
  const named: Record<string, MixpanelSDK> = {};
  const instance = (): MixpanelSDK => {
    let project = '';
    const report =
      (method: string) =>
      (...args: unknown[]): void => {
        (reports[project] ||= []).push([method, ...args]);
      };
    return {
      ...base,
      init: (token, _config, name) => {
        if (!name) {
          project ||= token;
          return;
        }
        if (!named[name]) {
          named[name] = instance();
          named[name].init(token);
        }
        return named[name];
      },
      track: report('track'),
      opt_in_tracking: report('opt_in_tracking'),
      opt_out_tracking: report('opt_out_tracking'),
    };
  };
  const main = instance();
  const env: Env = { mixpanel: main, document: mockScriptDocument() };
  return { env, reports, main };
}

function flow(env: Env, a: Settings, b: Settings) {
  return startFlow({
    destinations: {
      a: { code: { ...destinationMixpanel, env }, config: { settings: a } },
      b: { code: { ...destinationMixpanel, env }, config: { settings: b } },
    },
  });
}

const event = getEvent('product view');

describe('mixpanel projects', () => {
  it.each<[string, Settings, Settings]>([
    [
      'the main and a named instance',
      { apiKey: 'PROJECT_A' },
      { apiKey: 'PROJECT_B', instanceName: 'second' },
    ],
    [
      'two named instances',
      { apiKey: 'PROJECT_A', instanceName: 'first' },
      { apiKey: 'PROJECT_B', instanceName: 'second' },
    ],
  ])(
    'two destinations on %s each send only to their own project',
    async (_, a, b) => {
      const { env, reports } = pageEnv();
      const { elb } = await flow(env, a, b);

      expect((await elb(event)).ok).toBe(true);
      expect(reports).toEqual({
        PROJECT_A: [['track', 'product view', {}]],
        PROJECT_B: [['track', 'product view', {}]],
      });
    },
  );

  it('a consent change reaches only its own project', async () => {
    const { env, reports } = pageEnv();
    const { elb } = await startFlow({
      destinations: {
        a: {
          code: { ...destinationMixpanel, env },
          config: {
            consent: { analytics: true },
            settings: { apiKey: 'PROJECT_A' },
          },
        },
        b: {
          code: { ...destinationMixpanel, env },
          config: {
            consent: { marketing: true },
            settings: { apiKey: 'PROJECT_B', instanceName: 'second' },
          },
        },
      },
    });

    await elb('walker consent', { analytics: true, marketing: true });
    await elb('walker consent', { marketing: false });

    expect(reports).toEqual({
      PROJECT_A: [['opt_in_tracking']],
      PROJECT_B: [
        ['opt_in_tracking'],
        ['opt_out_tracking', { delete_user: false }],
      ],
    });
  });

  it.each<[string, Settings, Settings, string]>([
    [
      'another project without instanceName',
      { apiKey: 'PROJECT_A' },
      { apiKey: 'PROJECT_B' },
      'mixpanel already runs on this page for PROJECT_A, not PROJECT_B',
    ],
    [
      'the same project with another init option',
      { apiKey: 'PROJECT_A' },
      { apiKey: 'PROJECT_A', api_host: 'https://api-eu.mixpanel.com' },
      'mixpanel already runs on this page for PROJECT_A with other options',
    ],
    [
      'another project on the same instanceName',
      { apiKey: 'PROJECT_A', instanceName: 'second' },
      { apiKey: 'PROJECT_B', instanceName: 'second' },
      'mixpanel:second already runs on this page for PROJECT_A, not PROJECT_B',
    ],
  ])(
    '%s fails the second destination with config',
    async (_, a, b, message) => {
      const { env, reports } = pageEnv();
      const { elb } = await flow(env, a, b);

      const result = await elb(event);

      expect(Object.keys(result.done ?? {})).toEqual(['a']);
      expect(result.failed?.b?.reason).toMatchObject({
        code: 'config',
        message,
      });
      expect(reports).toEqual({ PROJECT_A: [['track', 'product view', {}]] });
    },
  );

  it.each<[string, Settings]>([
    ['without instanceName', { apiKey: 'PROJECT_A' }],
    ['on one instanceName', { apiKey: 'PROJECT_A', instanceName: 'second' }],
  ])('the same setup twice %s delivers both', async (_, settings) => {
    const { env } = pageEnv();
    const { elb } = await flow(env, settings, settings);

    const result = await elb(event);

    expect(Object.keys(result.done ?? {}).sort()).toEqual(['a', 'b']);
  });

  it.each<[string, (main: MixpanelSDK) => unknown]>([
    ['no instance', () => undefined],
    // mixpanel-browser returns mixpanel[name] as it is, a method for 'track'
    ['another value, as for the name track', (main) => main.track],
  ])(
    'an instanceName whose init returns %s fails with vendor-not-ready, and nothing reaches the main instance',
    async (_, named) => {
      const { env, reports, main } = pageEnv();
      const mixpanel: MixpanelSDK = {
        ...main,
        init: (token, config, name) =>
          name ? named(main) : main.init(token, config),
      };
      const { elb } = await startFlow({
        destinations: {
          b: {
            code: { ...destinationMixpanel, env: { ...env, mixpanel } },
            config: {
              settings: { apiKey: 'PROJECT_B', instanceName: 'second' },
            },
          },
        },
      });

      const result = await elb(event);

      expect(result.failed?.b?.reason).toMatchObject({
        code: 'vendor-not-ready',
      });
      expect(reports).toEqual({});
    },
  );
});
