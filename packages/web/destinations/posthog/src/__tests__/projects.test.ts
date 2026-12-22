import { startFlow } from '@walkeros/collector';
import { getEvent } from '@walkeros/core';
import { mockScriptDocument } from '@walkeros/web-core/dev';
import { destinationPostHog } from '..';
import type { Env, PostHogSDK, Settings } from '../types';

/**
 * One page's posthog-js as PostHog documents it: an instance reports to the
 * project of its first init and a later init is a no-op; init with a name
 * returns that named instance.
 */
function pageEnv() {
  const reports: Record<string, unknown[][]> = {};
  const named: Record<string, PostHogSDK> = {};
  const instance = (): PostHogSDK => {
    let project = '';
    let optedIn = false;
    const report =
      (method: string) =>
      (...args: unknown[]): void => {
        (reports[project] ||= []).push([method, ...args]);
      };
    const sdk: PostHogSDK = {
      init: (token, _config, name) => {
        if (name) return (named[name] ||= instance()).init(token);
        project ||= token;
        return sdk;
      },
      capture: (...args) => {
        report('capture')(...args);
        return { event: args[0] };
      },
      identify: report('identify'),
      setPersonProperties: report('setPersonProperties'),
      group: report('group'),
      reset: report('reset'),
      has_opted_in_capturing: () => optedIn,
      get_explicit_consent_status: () => 'pending',
      opt_in_capturing: () => {
        optedIn = true;
        report('opt_in_capturing')();
      },
      opt_out_capturing: () => {
        optedIn = false;
        report('opt_out_capturing')();
      },
    };
    return sdk;
  };
  const primary = instance();
  const env: Env = { posthog: primary, document: mockScriptDocument() };
  return { env, reports, primary };
}

function flow(env: Env, a: Settings, b: Settings) {
  return startFlow({
    destinations: {
      a: { code: { ...destinationPostHog, env }, config: { settings: a } },
      b: { code: { ...destinationPostHog, env }, config: { settings: b } },
    },
  });
}

const event = getEvent('product view');
const captured = [
  'capture',
  'product view',
  {},
  { timestamp: new Date(event.timestamp) },
];

describe('posthog projects', () => {
  it('two destinations with two accounts each send only to their own', async () => {
    const { env, reports } = pageEnv();
    const { elb } = await flow(
      env,
      { apiKey: 'PROJECT_A' },
      { apiKey: 'PROJECT_B', instanceName: 'second' },
    );

    expect((await elb(event)).ok).toBe(true);
    expect(reports).toEqual({
      PROJECT_A: [captured],
      PROJECT_B: [captured],
    });
  });

  it('a consent change reaches only its own project', async () => {
    const { env, reports } = pageEnv();
    const { elb } = await startFlow({
      destinations: {
        a: {
          code: { ...destinationPostHog, env },
          config: {
            consent: { analytics: true },
            settings: { apiKey: 'PROJECT_A' },
          },
        },
        b: {
          code: { ...destinationPostHog, env },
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
      PROJECT_A: [['opt_in_capturing']],
      PROJECT_B: [['opt_in_capturing'], ['opt_out_capturing']],
    });
  });

  it.each<[string, Settings, Settings, string]>([
    [
      'another project without instanceName',
      { apiKey: 'PROJECT_A' },
      { apiKey: 'PROJECT_B' },
      'posthog already runs on this page for PROJECT_A, not PROJECT_B',
    ],
    [
      'the same project with another init option',
      { apiKey: 'PROJECT_A' },
      { apiKey: 'PROJECT_A', api_host: 'https://eu.i.posthog.com' },
      'posthog already runs on this page for PROJECT_A with other options',
    ],
    [
      'another project on the same instanceName',
      { apiKey: 'PROJECT_A', instanceName: 'second' },
      { apiKey: 'PROJECT_B', instanceName: 'second' },
      'posthog:second already runs on this page for PROJECT_A, not PROJECT_B',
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
      expect(reports).toEqual({ PROJECT_A: [captured] });
    },
  );

  it('an instanceName whose init returns no instance fails with vendor-not-ready, and nothing reaches the primary instance', async () => {
    const { env, reports, primary } = pageEnv();
    const posthog: PostHogSDK = {
      ...primary,
      init: (token, config, name) =>
        name ? undefined : primary.init(token, config),
    };
    const { elb } = await startFlow({
      destinations: {
        b: {
          code: { ...destinationPostHog, env: { ...env, posthog } },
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
  });

  it.each<[string, Settings]>([
    ['without instanceName', { apiKey: 'PROJECT_A' }],
    ['on one instanceName', { apiKey: 'PROJECT_A', instanceName: 'second' }],
  ])('the same setup twice %s delivers both', async (_, settings) => {
    const { env } = pageEnv();
    const { elb } = await flow(env, settings, settings);

    const result = await elb(event);

    expect(Object.keys(result.done ?? {}).sort()).toEqual(['a', 'b']);
  });
});
