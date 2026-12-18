// mixpanel-browser is ESM-style and Jest's CJS transformer can't parse it at
// import time. The tests wire their own mock via env.mixpanel.
jest.mock('mixpanel-browser', () => ({
  __esModule: true,
  default: {},
}));

import { startFlow } from '@walkeros/collector';
import { clone, getEvent, Level } from '@walkeros/core';
import { mockScriptDocument } from '@walkeros/web-core/dev';
import { destinationMixpanel } from '..';
import { examples } from '../dev';
import type { Settings } from '../types';

describe('mixpanel destination', () => {
  it.each<[Partial<Settings>, string[], number]>([
    [{ batch_requests: false }, ['function', 'function'], 1],
    [{}, ['undefined', 'undefined'], 0],
  ])('reads the track answer with %j', async (extra, callbacks, count) => {
    const recorded: string[] = [];
    const lines: Array<[string, unknown]> = [];
    const env = clone(examples.env.push);
    env.document = mockScriptDocument();
    if (!env.mixpanel) throw new Error('env.mixpanel missing');
    env.mixpanel.track = (_event, _properties, callback) => {
      recorded.push(typeof callback);
      callback?.(0);
    };
    const { elb } = await startFlow({
      logger: {
        handler: (level, message, context) => {
          if (level === Level.ERROR) lines.push([message, context]);
        },
      },
      destinations: {
        mixpanel: {
          code: { ...destinationMixpanel, env },
          config: { settings: { apiKey: 'k', ...extra } },
        },
      },
    });

    expect((await elb(getEvent('product view'))).ok).toBe(true);
    expect((await elb(getEvent('product view'))).ok).toBe(true);

    expect(recorded).toEqual(callbacks);
    expect(lines).toEqual(
      Array.from({ length: count }, () => [
        expect.stringMatching(/^Mixpanel did not take the event/),
        expect.objectContaining({
          code: 'vendor-error',
          event: 'product view',
        }),
      ]),
    );
  });
});
