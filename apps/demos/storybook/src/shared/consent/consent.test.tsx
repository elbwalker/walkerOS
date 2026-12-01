import {
  act,
  fireEvent,
  render,
  renderHook,
  within,
} from '@testing-library/react';
import {
  isObject,
  type Collector,
  type Destination,
  type Elb,
  type WalkerOS,
} from '@walkeros/core';
import { startFlow } from '@walkeros/collector';
import { sourceBrowser } from '@walkeros/web-source-browser';
import { sourceSession } from '@walkeros/web-source-session';
import { MediaPage } from '../../demos/media';
import { bootDemo } from '../../site/boot';
import { ShopSitePage } from '../../site/pages';
import { WALKER_JS_URL, currentElb } from '../../site/walkerjs';
import type { PageElb } from '../controls';
import { ConsentBanner } from './ConsentBanner';
import { useDemoConsent } from './useDemoConsent';

// A fake elb that records every call. It stands in for the page's elb (a
// queue or the browser source's push); nothing is delivered and no delivery
// is claimed, these tests check which commands the consent bar sends.
function fakeElb(
  answer: () => Elb.PushResult | Promise<Elb.PushResult> = () => ({
    ok: true,
  }),
) {
  const calls: unknown[][] = [];
  const elb: PageElb = async (...args: unknown[]) => {
    calls.push(args);
    return answer();
  };
  return { elb, calls };
}

// Lets every pending send settle (the hook uses no timers).
const settle = () =>
  act(async () => {
    await new Promise((resolve) => setTimeout(resolve, 0));
  });

const accepted = ['walker consent', { functional: true, marketing: true }];
const denied = ['walker consent', { functional: false, marketing: false }];
// Decline unsets the ids before it revokes, so no later event carries them.
const forgotten = ['walker user', { device: undefined, session: undefined }];

beforeEach(() => {
  jest.useRealTimers();
  localStorage.clear();
});

// Accept grants functional and marketing; Decline grants neither.
test.each([
  {
    choice: 'Accept',
    state: 'accepted',
    commands: [
      ['walker user', { device: expect.stringMatching(/^[0-9a-z]{5}$/) }],
      accepted,
    ],
  },
  {
    choice: 'Decline',
    state: 'denied',
    commands: [forgotten, denied],
  },
])(
  '$choice sends its commands in order',
  async ({ choice, state, commands }) => {
    const { elb, calls } = fakeElb();
    const { result } = renderHook(() => useDemoConsent(() => elb));

    act(() =>
      choice === 'Accept' ? result.current.onAccept() : result.current.onDeny(),
    );
    await settle();

    expect(result.current.state).toBe(state);
    expect(result.current.notice).toBeUndefined();
    expect(calls).toStrictEqual(commands);
  },
);

test('a second Accept reuses the device', async () => {
  const { elb, calls } = fakeElb();
  const { result } = renderHook(() => useDemoConsent(() => elb));

  act(() => result.current.onAccept());
  await settle();
  act(() => result.current.onAccept());
  await settle();

  expect(calls[2]).toStrictEqual(calls[0]);
  expect(calls[3]).toStrictEqual(accepted);
});

// Nothing joins the visitor across a Decline.
test('an Accept after a Decline gets a new device', async () => {
  jest.spyOn(Math, 'random').mockReturnValueOnce(0.1).mockReturnValueOnce(0.2);
  const { elb, calls } = fakeElb();
  const { result } = renderHook(() => useDemoConsent(() => elb));

  act(() => result.current.onAccept());
  await settle();
  act(() => result.current.onDeny());
  await settle();
  act(() => result.current.onAccept());
  await settle();

  const devices = calls
    .filter(([command]) => command === 'walker user')
    .map(([, data]) => isObject(data) && data.device);
  expect(devices).toHaveLength(3);
  expect(devices[2]).not.toBe(devices[0]);
});

test('no consent command sets a user id or a session', async () => {
  const { elb, calls } = fakeElb();
  const { result } = renderHook(() => useDemoConsent(() => elb));

  act(() => result.current.onAccept());
  await settle();
  act(() => result.current.onDeny());
  await settle();
  act(() => result.current.onAccept());
  await settle();

  expect(calls).toHaveLength(6);
  // The persona owns `user.id`; a session id is only ever unset.
  expect(
    calls
      .filter(([command]) => command === 'walker user')
      .map(([, data]) => data),
  ).toEqual([
    { device: expect.any(String) },
    { device: undefined, session: undefined },
    { device: expect.any(String) },
  ]);
});

test('Reset forgets the choice and sends nothing', async () => {
  const { elb, calls } = fakeElb();
  const { result } = renderHook(() => useDemoConsent(() => elb));

  act(() => result.current.onAccept());
  await settle();
  act(() => result.current.onReset());
  await settle();

  expect(result.current.state).toBe('unknown');
  expect(result.current.notice).toBeUndefined();
  expect(calls).toHaveLength(2);
});

test('without a running walkerOS the choice shows, with a notice', () => {
  const { result } = renderHook(() => useDemoConsent(() => undefined));

  act(() => result.current.onAccept());

  expect(result.current.state).toBe('accepted');
  expect(result.current.notice).toBe('Not sent: walkerOS is not running.');
});

test('a failed send shows its error', async () => {
  const { elb } = fakeElb(() => ({ ok: false, error: 'consent rejected' }));
  const { result } = renderHook(() => useDemoConsent(() => elb));

  act(() => result.current.onDeny());
  await settle();

  expect(result.current.state).toBe('denied');
  expect(result.current.notice).toBe('Not sent: consent rejected');
});

test('a send that throws shows its message', async () => {
  const { elb } = fakeElb(() => Promise.reject(new Error('queue closed')));
  const { result } = renderHook(() => useDemoConsent(() => elb));

  act(() => result.current.onAccept());
  await settle();

  expect(result.current.notice).toBe('Not sent: queue closed');
});

test('an earlier send that settles late never overwrites a later choice', async () => {
  let release: (result: Elb.PushResult) => void = () => {};
  const late = new Promise<Elb.PushResult>((resolve) => {
    release = resolve;
  });
  const answers: Array<Promise<Elb.PushResult>> = [late];
  const { elb, calls } = fakeElb(() => answers.shift() ?? { ok: true });
  const { result } = renderHook(() => useDemoConsent(() => elb));

  act(() => result.current.onAccept()); // its first send waits
  act(() => result.current.onDeny());
  await settle();
  release({ ok: false, error: 'too late' });
  await settle();

  expect(result.current.state).toBe('denied');
  expect(result.current.notice).toBeUndefined();
  // The replaced Accept stops after its first command: Deny's stand last.
  expect(calls).toHaveLength(3);
  expect(calls.at(-1)).toStrictEqual(denied);
});

test('a Reset stops a choice still on its way', async () => {
  let release: (result: Elb.PushResult) => void = () => {};
  const late = new Promise<Elb.PushResult>((resolve) => {
    release = resolve;
  });
  const answers: Array<Promise<Elb.PushResult>> = [late];
  const { elb, calls } = fakeElb(() => answers.shift() ?? { ok: true });
  const { result } = renderHook(() => useDemoConsent(() => elb));

  act(() => result.current.onAccept());
  act(() => result.current.onReset());
  release({ ok: true });
  await settle();

  expect(result.current.state).toBe('unknown');
  expect(calls).toHaveLength(1);
});

describe('persist', () => {
  test('stores the choice and the device id', async () => {
    const { elb, calls } = fakeElb();
    const { result } = renderHook(() =>
      useDemoConsent(() => elb, { persist: true }),
    );

    act(() => result.current.onAccept());
    await settle();

    expect(localStorage.getItem('consentState')).toBe('accepted');
    expect(calls[0]).toStrictEqual([
      'walker user',
      { device: localStorage.getItem('demoDeviceId') },
    ]);
  });

  test('re-applies a stored acceptance on mount with the stored device', async () => {
    localStorage.setItem('consentState', 'accepted');
    localStorage.setItem('demoDeviceId', 'abcde');
    const { elb, calls } = fakeElb();
    const { result } = renderHook(() =>
      useDemoConsent(() => elb, { persist: true }),
    );
    await settle();

    expect(result.current.state).toBe('accepted');
    expect(calls).toStrictEqual([
      ['walker user', { device: 'abcde' }],
      accepted,
    ]);
  });

  test('re-applies a stored denial on mount', async () => {
    localStorage.setItem('consentState', 'denied');
    const { elb, calls } = fakeElb();
    const { result } = renderHook(() =>
      useDemoConsent(() => elb, { persist: true }),
    );
    await settle();

    expect(result.current.state).toBe('denied');
    expect(calls).toStrictEqual([forgotten, denied]);
  });

  test('Reset removes the choice and keeps the device id', async () => {
    const { elb } = fakeElb();
    const { result } = renderHook(() =>
      useDemoConsent(() => elb, { persist: true }),
    );

    act(() => result.current.onAccept());
    await settle();
    const device = localStorage.getItem('demoDeviceId');
    act(() => result.current.onReset());

    expect(localStorage.getItem('consentState')).toBeNull();
    expect(localStorage.getItem('demoDeviceId')).toBe(device);
  });

  test('works when storage is blocked', async () => {
    const blocked = () => {
      throw new Error('storage blocked');
    };
    jest.spyOn(Storage.prototype, 'getItem').mockImplementation(blocked);
    jest.spyOn(Storage.prototype, 'setItem').mockImplementation(blocked);
    const { elb, calls } = fakeElb();
    const { result } = renderHook(() =>
      useDemoConsent(() => elb, { persist: true }),
    );

    act(() => result.current.onAccept());
    await settle();

    expect(result.current.state).toBe('accepted');
    expect(calls).toHaveLength(2);
  });

  test('without persist nothing is stored', async () => {
    const { elb } = fakeElb();
    const { result } = renderHook(() => useDemoConsent(() => elb));

    act(() => result.current.onAccept());
    await settle();

    expect(localStorage.length).toBe(0);
  });
});

describe('with the session source of the demo flow', () => {
  // The session source's ids and the banner's own device id.
  const idKeys = ['elbDeviceId', 'elbSessionId', 'demoDeviceId'];
  let collector: Collector.Instance | undefined;

  // The browser source puts its elb on the page, as walker.js does; the
  // session source runs with the stage flow's settings.
  async function startWalkerOS(events: WalkerOS.Event[] = []) {
    const capture: Destination.Instance = {
      type: 'capture',
      config: {},
      push: (event) => {
        events.push(event);
      },
    };
    await act(async () => {
      ({ collector } = await startFlow({
        run: true,
        sources: {
          browser: { code: sourceBrowser, config: { settings: {} } },
          session: {
            code: sourceSession,
            config: { settings: { storage: true, consent: 'functional' } },
          },
        },
        destinations: { capture: { code: capture } },
      }));
    });
  }

  const choose = async (container: HTMLElement, name: string) => {
    act(() => {
      fireEvent.click(within(container).getByRole('button', { name }));
    });
    await settle();
  };

  // jsdom with real timers reports no navigation entry; the session source
  // starts a window session only on a page the visitor navigated to, as on
  // a fresh load in a browser.
  beforeEach(() => {
    Object.defineProperty(window.performance, 'getEntriesByType', {
      configurable: true,
      value: () => [{ type: 'navigate' }],
    });
  });

  afterEach(async () => {
    await act(async () => {
      await collector?.command('shutdown');
    });
    collector = undefined;
    Reflect.deleteProperty(window, 'elb');
    Reflect.deleteProperty(window.performance, 'getEntriesByType');
  });

  test('a Decline after an Accept leaves no id in storage', async () => {
    await startWalkerOS();
    const { container } = render(
      <ConsentBanner getElb={() => currentElb(window)} persist />,
    );

    await choose(container, 'Accept');
    expect(idKeys.map((key) => localStorage.getItem(key))).toEqual([
      expect.any(String),
      expect.any(String),
      expect.any(String),
    ]);

    await choose(container, 'Decline');
    expect(idKeys.map((key) => localStorage.getItem(key))).toEqual([
      null,
      null,
      null,
    ]);
  });

  // The ids of the storage session it just deleted must not ride along on
  // the window session start or on any event after it.
  test('a Decline after an Accept sends no device or session id', async () => {
    const events: WalkerOS.Event[] = [];
    await startWalkerOS(events);
    const { container } = render(
      <ConsentBanner getElb={() => currentElb(window)} persist />,
    );

    await choose(container, 'Accept');
    await choose(container, 'Decline');
    await act(async () => {
      await currentElb(window)?.('demo check');
    });

    const windowStart = events.find(
      (event) => event.name === 'session start' && event.data.storage === false,
    );
    const next = events.find((event) => event.name === 'demo check');
    expect(
      [windowStart, next].map((event) => [
        event?.name,
        event?.user.session,
        event?.user.device,
      ]),
    ).toEqual([
      ['session start', undefined, undefined],
      ['demo check', undefined, undefined],
    ]);
  });

  test('a Decline starts a session in the window and writes nothing to storage', async () => {
    const events: WalkerOS.Event[] = [];
    await startWalkerOS(events);
    const { container } = render(
      <ConsentBanner getElb={() => currentElb(window)} />,
    );

    await choose(container, 'Decline');

    const start = events.find((event) => event.name === 'session start');
    expect(start?.data).toMatchObject({
      storage: false,
      id: expect.any(String),
    });
    expect(localStorage.length).toBe(0);
    expect(sessionStorage.length).toBe(0);
  });
});

test.each([
  { page: 'Shop', Page: ShopSitePage },
  { page: 'Media', Page: MediaPage },
])(
  'the site renders one consent banner beside the $page page, none inside it',
  async ({ Page }) => {
    const root = document.createElement('div');
    document.body.appendChild(root);
    const reactRoot = await act(async () => bootDemo(Page, root, () => {}));

    const banners = within(root).getAllByRole('region', { name: 'Consent' });
    expect(banners).toHaveLength(1);
    expect(banners[0].parentElement).toBe(root);
    expect(within(root).getAllByRole('button', { name: 'Accept' })).toEqual([
      within(banners[0]).getByRole('button', { name: 'Accept' }),
    ]);

    act(() => reactRoot.unmount());
    document
      .querySelectorAll(`script[src="${WALKER_JS_URL}"]`)
      .forEach((script) => script.remove());
    Reflect.deleteProperty(window, 'elb');
    Reflect.deleteProperty(window, 'elbLayer');
  },
);
