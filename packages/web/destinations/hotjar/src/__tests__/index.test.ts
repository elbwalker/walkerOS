import { startFlow } from '@walkeros/collector';
import { getEvent } from '@walkeros/core';
import { mockScriptDocument } from '@walkeros/web-core/dev';
import { destinationHotjar } from '..';
import type { HotjarSDK, Settings } from '../types';

// The @hotjar/browser package is ESM -- stub the import so Jest can load it.
jest.mock('@hotjar/browser', () => ({ __esModule: true, default: {} }));

function recordingHotjar(calls: unknown[][]): HotjarSDK {
  const record =
    (name: string) =>
    (...args: unknown[]) => {
      calls.push([name, ...args]);
      return true;
    };
  return {
    init: record('init'),
    event: record('event'),
    identify: record('identify'),
    stateChange: record('stateChange'),
    isReady: () => true,
  };
}

describe('hotjar destination', () => {
  it.each<[string, Settings, string]>([
    [
      'another site',
      { siteId: 2222 },
      'hotjar already runs on this page for 1111, not 2222',
    ],
    [
      'the same site with a nonce',
      { siteId: 1111, nonce: 'n0nce-value' },
      'hotjar already runs on this page for 1111 with other options',
    ],
  ])(
    'fails the init of a second destination with %s with config and keeps the first delivering',
    async (_, settings, message) => {
      const page = mockScriptDocument();
      const first: unknown[][] = [];
      const second: unknown[][] = [];
      const { elb } = await startFlow({
        destinations: {
          first: {
            code: {
              ...destinationHotjar,
              env: { hotjar: recordingHotjar(first), document: page },
            },
            config: { settings: { siteId: 1111 } },
          },
          second: {
            code: {
              ...destinationHotjar,
              env: { hotjar: recordingHotjar(second), document: page },
            },
            config: { settings },
          },
        },
      });

      const result = await elb(getEvent('page view'));

      expect(Object.keys(result.done ?? {})).toEqual(['first']);
      expect(result.failed?.second?.reason).toMatchObject({
        code: 'config',
        message,
      });
      expect(first).toContainEqual(['event', 'page view']);
      expect(second).toEqual([]);
    },
  );
});
