import { startFlow } from '@walkeros/collector';
import type { Logger } from '@walkeros/core';
import { getEvent, Level } from '@walkeros/core';
import { destinationFullStory } from '..';

// The real @fullstory/browser 2.1.2: its snippet inserts fs.js, which jsdom
// never fetches, and rejects its Async calls once the script fires error.
const SCRIPT =
  'script[src="https://edge.fullstory.com/s/fs.js?org=o-TEST-na1"]';

const macrotask = () => new Promise((resolve) => setTimeout(resolve, 0));

async function flow() {
  const errors: string[] = [];
  const handler: Logger.Handler = (level, message) => {
    if (level === Level.ERROR) errors.push(message);
  };
  const { elb } = await startFlow({
    logger: { handler },
    destinations: {
      fullstory: {
        code: destinationFullStory,
        config: { settings: { orgId: 'o-TEST-na1' } },
      },
    },
  });
  return { elb, errors };
}

describe('fullstory destination on the real SDK', () => {
  beforeEach(() => {
    jest.useRealTimers();
    for (const key of Object.keys(window))
      if (key === 'FS') Reflect.deleteProperty(window, key);
  });

  it('fails pushes with vendor-not-loaded once fs.js failed to load, with one ERROR line', async () => {
    const { elb, errors } = await flow();

    expect((await elb(getEvent('page view'))).ok).toBe(true);
    const script = document.querySelector(SCRIPT);
    expect(script).not.toBeNull();
    script?.dispatchEvent(new Event('error'));
    await macrotask();
    const result = await elb(getEvent('product view'));

    expect(result.failed?.fullstory?.reason).toMatchObject({
      code: 'vendor-not-loaded',
      retryable: false,
    });
    expect(errors).toEqual([
      expect.stringMatching(
        /^FullStory script failed to load: calls made before it may be lost/,
      ),
    ]);
  });

  // The SDK starts once per load, so this runs on a load of its own.
  it("loads an EU org's fs.js from its region and sends through settings.namespace", async () => {
    await jest.isolateModulesAsync(async () => {
      const { destinationFullStory: destination } =
        jest.requireActual<typeof import('..')>('..');
      const { startFlow: start } = jest.requireActual<
        typeof import('@walkeros/collector')
      >('@walkeros/collector');
      const { elb } = await start({
        destinations: {
          fullstory: {
            code: destination,
            config: {
              settings: { orgId: 'o-TEST-eu1', namespace: 'replay' },
              // A number is outside the SDK's types: sent through the global
              mapping: {
                user: {
                  login: {
                    settings: { identify: { map: { uid: { value: 42 } } } },
                  },
                },
              },
            },
          },
        },
      });

      expect((await elb(getEvent('user login'))).failed).toBeUndefined();

      expect(
        document.querySelector(
          'script[src="https://edge.eu1.fullstory.com/s/fs.js?org=o-TEST-eu1"]',
        ),
      ).not.toBeNull();
      const { q } = Reflect.get(window, 'replay');
      expect(q).toContainEqual(
        expect.arrayContaining(['setIdentity', { uid: 42 }]),
      );
    });
  });

  // FullStory's own answers, as fs.js gives them: a blocked script, a
  // refused session (an unknown org), a call while capture is shut down.
  it.each<[string, RegExp[]]>([
    [
      'Error loading edge.fullstory.com/s/fs.js',
      [/^FullStory script failed to load: calls made before it may be lost/],
    ],
    [
      'Capture disabled. Turn on debug mode for more information.',
      [/^FullStory refused a call/],
    ],
    ['Shutdown called.', []],
  ])(
    'reads what FullStory reports on a page that already runs it: %s',
    async (reason, lines) => {
      // FullStory's own snippet on the page, whose session call rejects.
      Object.assign(window, {
        FS: (operation: string) =>
          operation === 'getSessionAsync'
            ? Promise.reject(new Error(reason))
            : undefined,
      });
      const { elb, errors } = await flow();

      expect((await elb(getEvent('page view'))).ok).toBe(true);
      await macrotask();
      expect((await elb(getEvent('product view'))).ok).toBe(true);

      expect(errors).toEqual(lines.map((line) => expect.stringMatching(line)));
    },
  );
});
