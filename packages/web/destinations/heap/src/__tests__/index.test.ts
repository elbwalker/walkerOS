import { startFlow } from '@walkeros/collector';
import { getEvent } from '@walkeros/core';
import { destinationHeap } from '..';
import { mockScriptDocument } from '@walkeros/web-core/dev';
import type { HeapSDK, Settings } from '../types';

const SRC = 'https://cdn.heapanalytics.com/js/heap-APPID.js';

/** The script `loadVendor` added, once the destination initialized. */
async function injected(src: string): Promise<Element | null> {
  for (let tick = 0; tick < 50; tick++) {
    const script = document.querySelector(`script[src="${src}"]`);
    if (script) return script;
    await new Promise((resolve) => setTimeout(resolve, 1));
  }
  return null;
}

/** The classic SDK's object as it replaces window.heap on load (no start/stopTracking). */
function classicHeap(tracked: string[]): HeapSDK {
  const noop = () => undefined;
  return {
    appid: 'APPID',
    track: (name) => {
      tracked.push(name);
    },
    identify: noop,
    resetIdentity: noop,
    addUserProperties: noop,
    addEventProperties: noop,
    clearEventProperties: noop,
  };
}

describe('heap destination', () => {
  beforeEach(() => {
    jest.useRealTimers();
    delete window.heap;
  });

  it('sends the events pushed before the classic SDK loaded once it has, and takes consent commands', async () => {
    const tracked: string[] = [];
    const { elb, collector } = await startFlow({
      destinations: {
        heap: {
          code: destinationHeap,
          config: {
            loadScript: true,
            consent: { analytics: true },
            settings: { appId: 'APPID' },
          },
        },
      },
    });

    // The grant starts the destination, whose consent call waits for the SDK.
    const granted = elb('walker consent', { analytics: true });
    const script = await injected(SRC);
    expect(script?.hasAttribute('data-walkeros-vendor')).toBe(true);
    const first = elb(getEvent('page view'));
    // The SDK read the app id from window.heap and replaces it on load.
    expect(window.heap?.appid).toBe('APPID');
    window.heap = classicHeap(tracked);
    script?.dispatchEvent(new Event('load'));

    await granted;
    expect((await first).ok).toBe(true);
    await elb('walker consent', { analytics: true });
    expect((await elb(getEvent('product view'))).ok).toBe(true);

    expect(tracked).toEqual(['page view', 'product view']);
    expect(collector.status.destinations.heap?.failed ?? 0).toBe(0);
  });

  it('writes disableTextCapture, secureCookie and heapConfig into the loader only with loadScript', async () => {
    const settings = {
      appId: 'APPID',
      secureCookie: true,
      heapConfig: { trackingServer: 'https://heap.example.com' },
    };
    await startFlow({
      destinations: {
        heap: {
          code: {
            ...destinationHeap,
            env: {
              window: { heap: classicHeap([]) },
              document: mockScriptDocument(),
            },
          },
          config: { loadScript: true, settings },
        },
      },
    });
    expect(window.heap).toEqual({
      appid: 'APPID',
      config: {
        disableTextCapture: true,
        secureCookie: true,
        trackingServer: 'https://heap.example.com',
      },
    });

    delete window.heap;
    await startFlow({
      destinations: { heap: { code: destinationHeap, config: { settings } } },
    });
    expect(window.heap).toBeUndefined();
  });

  it.each<[string, Settings, string]>([
    [
      'another app',
      { appId: 'second-app' },
      'heap already runs on this page for first-app, not second-app',
    ],
    [
      'the same app with text capture on',
      { appId: 'first-app', disableTextCapture: false },
      'heap already runs on this page for first-app with other options',
    ],
  ])(
    'fails the init of a second destination with %s with config and keeps the first delivering',
    async (_, settings, message) => {
      const page = mockScriptDocument();
      const first: string[] = [];
      const second: string[] = [];
      const { elb } = await startFlow({
        destinations: {
          first: {
            code: {
              ...destinationHeap,
              env: { window: { heap: classicHeap(first) }, document: page },
            },
            config: { loadScript: true, settings: { appId: 'first-app' } },
          },
          second: {
            code: {
              ...destinationHeap,
              env: { window: { heap: classicHeap(second) }, document: page },
            },
            config: { loadScript: true, settings },
          },
        },
      });

      const result = await elb(getEvent('page view'));

      expect(Object.keys(result.done ?? {})).toEqual(['first']);
      expect(result.failed?.second?.reason).toMatchObject({
        code: 'config',
        message,
      });
      expect(first).toEqual(['page view']);
      expect(second).toEqual([]);
    },
  );
});
