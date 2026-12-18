import { startFlow } from '@walkeros/collector';
import { clone, getEvent } from '@walkeros/core';
import { destinationTikTok } from '..';
import { examples } from '../dev';
import type { Settings } from '../types';

describe('tiktok destination consent', () => {
  it.each<[Partial<Settings>, string[]]>([
    [{ apiKey: 'k' }, ['grantConsent', 'holdConsent']],
    [{ apiKey: 'k', deleteOnRevoke: true }, ['grantConsent', 'revokeConsent']],
  ])(
    "answers a consent change with TikTok's consent mode: %j",
    async (settings, expected) => {
      const calls: string[] = [];
      const env = clone(examples.env.push);
      env.window.ttq.holdConsent = () => calls.push('holdConsent');
      env.window.ttq.revokeConsent = () => calls.push('revokeConsent');
      env.window.ttq.grantConsent = () => calls.push('grantConsent');
      const { elb } = await startFlow({
        destinations: {
          tiktok: {
            code: { ...destinationTikTok, env },
            config: {
              consent: { marketing: true },
              loadScript: false,
              settings,
            },
          },
        },
      });

      await elb('walker consent', { marketing: true });
      await elb('walker consent', { analytics: true });
      await elb('walker consent', { marketing: false });

      expect(calls).toEqual(expected);
    },
  );

  it.each([
    ['limited_data_use', 'yes', 'TikTok limited_data_use is not a boolean'],
  ])('refuses %s at init', async (key, value, message) => {
    const calls: string[] = [];
    const env = clone(examples.env.push);
    env.window.ttq.load = (...args) => calls.push(`load ${args[0]}`);
    env.window.ttq.instance = () => {
      calls.push('instance');
      return { track: () => {}, page: () => {}, identify: () => {} };
    };
    const { elb } = await startFlow({
      destinations: {
        tiktok: {
          code: { ...destinationTikTok, env },
          config: { settings: { apiKey: 'k', [key]: value } },
        },
      },
    });

    const result = await elb(getEvent('product view'));

    expect(result.failed?.tiktok?.reason).toMatchObject({
      code: 'config',
      message,
    });
    expect(calls).toEqual([]);
  });
});
