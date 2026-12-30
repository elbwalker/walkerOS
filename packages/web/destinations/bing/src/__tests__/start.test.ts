import type { Elb } from '@walkeros/core';
import type { Tag } from '../types';
import { startFlow } from '@walkeros/collector';
import { destinationBing } from '..';
import { examples } from '../dev';
import { event, microsoft, named, REVENUE, start, wait } from './tag';

const reason = (result: Elb.PushResult) => result.failed?.bing?.reason;

/** The collector's own timer or the package's, whichever ends first. */
const LATE = expect.objectContaining({
  code: expect.stringMatching(/^(vendor-)?timeout$/),
});

beforeEach(() => {
  jest.useRealTimers();
});

describe('start of the tag', () => {
  it('sends the events pushed while the tag starts in their order', async () => {
    const { UET, sent } = microsoft(120);
    const { elb } = await start(UET);

    await Promise.all(
      ['a', 'b', 'c', 'd'].map(async (id, index) => {
        await wait(index * 31);
        await elb(event(id, {}, index ? 'order complete' : 'page view'));
      }),
    );

    expect(named(sent)).toEqual(['/a', 'b', 'c', 'd']);
  });

  it('keeps sending after a value Microsoft refuses', async () => {
    const { UET, sent } = microsoft(60);
    const { elb } = await start(UET, { data: REVENUE });

    const [first, bad, last] = await Promise.all([
      elb(event('a', { value: 1, currency: 'EUR' })),
      elb(event('bad', { value: 1, currency: 'EURO' })),
      elb(event('b', { value: 1, currency: 'EUR' })),
    ]);

    expect(reason(first)).toBeUndefined();
    expect(reason(bad)).toMatchObject({
      code: 'transport',
      retryable: false,
    });
    expect(reason(last)).toBeUndefined();
    expect(named(sent)).toEqual(['a', 'b']);
  });

  it('never sends a push later that was reported as timed out', async () => {
    const { UET, sent } = microsoft(200);
    const { elb } = await start(UET, { timeout: 100 });

    expect(reason(await elb(event('late')))).toEqual(LATE);
    await wait(200);
    expect(sent).toEqual([]);

    await elb(event('next'));
    expect(named(sent)).toEqual(['next']);
  });

  it('nor when the tag starts right after the timeout', async () => {
    // A slow machine would start the push, and so its timeout, after the tag's
    jest.useFakeTimers();
    const sent: unknown[][] = [];
    let startsAt = Infinity;
    class UET implements Tag {
      get uetLoaded() {
        return Date.now() >= startsAt;
      }
      push(...call: unknown[]) {
        sent.push(call);
      }
    }
    const { elb } = await start(UET, { timeout: 100 });

    startsAt = Date.now() + 101;
    const late = elb(event('late'));
    await jest.advanceTimersByTimeAsync(150);

    expect(reason(await late)).toEqual(LATE);
    expect(sent).toEqual([]);
  });

  it('gives a push its full time while an earlier one still waits', async () => {
    const { UET, sent } = microsoft(400);
    const { elb } = await start(UET, { timeout: 300 });

    const first = elb(event('a'));
    await wait(200);
    const second = elb(event('b'));

    expect(reason(await first)).toEqual(LATE);
    expect(reason(await second)).toBeUndefined();
    expect(named(sent)).toEqual(['b']);
  });

  it('fails each push while the tag does not start and waits anew for the next', async () => {
    const sent: unknown[][] = [];
    let running = false;
    class UET implements Tag {
      get uetLoaded() {
        return running;
      }
      push(...call: unknown[]) {
        sent.push(call);
      }
    }
    const { elb } = await start(UET, { timeout: 50 });

    expect(reason(await elb(event('a')))).toEqual(LATE);
    expect(reason(await elb(event('b')))).toEqual(LATE);
    running = true;
    await elb(event('c'));

    expect(named(sent)).toEqual(['c']);
  });

  it('gives two steps with one settings object their own tag', async () => {
    const { UET, sent, options } = microsoft(0);
    const { elb } = await start(UET, {}, ['one', 'two']);

    await elb(event('a'));

    expect(options).toHaveLength(2);
    expect(options[0].q).not.toBe(options[1].q);
    expect(named(sent)).toEqual(['a', 'a']);
  });

  it('fails with vendor-not-ready without loadScript and without bat.js', async () => {
    const { elb } = await start(undefined);

    expect(reason(await elb(event('a')))).toMatchObject({
      code: 'vendor-not-ready',
    });
  });
});

describe('script on the page', () => {
  const script = () => document.querySelector('script');
  const quickStart = () =>
    startFlow({
      logger: { handler: () => {} },
      destinations: {
        bing: {
          code: destinationBing,
          config: {
            loadScript: true,
            settings: { ...examples.minimal.settings },
          },
        },
      },
    });

  afterEach(() => {
    script()?.remove();
    delete window.UET;
  });

  it("loads Microsoft's script as utf-8 and sends without an env", async () => {
    const { UET, sent } = microsoft(0);
    const { elb } = await quickStart();

    expect(script()?.src).toBe('https://bat.bing.com/bat.js');
    // Microsoft's hashes are wrong on a page that is not UTF-8 without it
    expect(script()?.getAttribute('charset')).toBe('utf-8');

    const push = elb(event('a'));
    window.UET = UET;
    script()?.dispatchEvent(new Event('load'));
    await push;

    expect(named(sent)).toEqual(['a']);
  });

  it('fails with vendor-not-loaded when the script is blocked', async () => {
    const { elb } = await quickStart();

    script()?.dispatchEvent(new Event('error'));

    expect(reason(await elb(event('a')))).toMatchObject({
      code: 'vendor-not-loaded',
    });
  });
});

describe('another tag on the page', () => {
  const own = examples.minimal.settings.tagId;
  const DOUBLED = [
    expect.objectContaining({
      level: 'ERROR',
      code: 'config',
      message: expect.stringContaining('page views count twice'),
    }),
  ];

  it.each([
    ['our tag id as text', { beaconParams: { ti: own } }, DOUBLED],
    ['our tag id as number', { beaconParams: { ti: Number(own) } }, DOUBLED],
    ['another tag id', { beaconParams: { ti: '87654321' } }, []],
    ['a queue no tag runs yet', [['event', 'x', {}]], []],
  ])('reports %s once at most', async (_, uetq, expected) => {
    const { UET, sent } = microsoft(0);
    const { elb, lines, window } = await start(UET);
    const before = JSON.stringify(uetq);

    // It may start after ours
    await elb(event('a'));
    window.uetq = uetq;
    await elb(event('b'));
    await elb(event('c'));

    expect(lines).toEqual(expected);
    expect(window.uetq).toBe(uetq);
    expect(JSON.stringify(uetq)).toBe(before);
    expect(named(sent)).toEqual(['a', 'b', 'c']);
  });
});
