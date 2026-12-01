import { act, fireEvent, render, within } from '@testing-library/react';
import type { DemoControls } from '../../../../shared/controls';
import { VideoPlayer } from './VideoPlayer';

const video = { id: 'C_12345', title: 'Life in Code', duration: 30 };
const piece = { id: 'C_12345', title: 'Life in Code', duration: 30 };

// The frames the player asks for, run by hand with the gap a test chooses,
// as the browser runs them at its frame rate or after a stalled tab.
let frames = new Map<number, FrameRequestCallback>();
let nextFrame = 0;
let now = 0;

beforeEach(() => {
  frames = new Map();
  nextFrame = 0;
  now = 1000;
  jest.spyOn(window, 'requestAnimationFrame').mockImplementation((tick) => {
    frames.set(++nextFrame, tick);
    return nextFrame;
  });
  jest
    .spyOn(window, 'cancelAnimationFrame')
    .mockImplementation((id) => frames.delete(id));
});

afterEach(() => {
  Reflect.deleteProperty(window, 'matchMedia');
});

const frame = (gapMs: number) =>
  act(() => {
    now += gapMs;
    const due = [...frames.values()];
    frames = new Map();
    due.forEach((tick) => tick(now));
  });

// Plays for a while in 100 ms frames; the first frame of a run only starts
// its clock.
const playFor = (seconds: number) => {
  frame(0);
  for (let elapsed = 0; elapsed < seconds * 1000; elapsed += 100) frame(100);
};

type Press = (name: string) => void;

function renderPlayer(elb: DemoControls['elb'] = async () => ({ ok: true })) {
  const { container } = render(<VideoPlayer video={video} elb={elb} />);
  const root = container.firstElementChild;
  if (!(root instanceof HTMLElement)) throw new Error('No player.');
  const press: Press = (name) =>
    act(() => {
      fireEvent.click(within(container).getByRole('button', { name }));
    });
  return { container, root, press };
}

const cssValue = (root: HTMLElement, name: string) =>
  root.style.getPropertyValue(name);

function recording() {
  const sent: unknown[][] = [];
  const elb: DemoControls['elb'] = async (...args: unknown[]) => {
    sent.push(args);
    return { ok: true };
  };
  return { sent, elb };
}

const start = ['video start', { ...piece, position: 0 }];
const progress = (percent: number, position: number) => [
  'video progress',
  { ...piece, percent, position },
];
const marks = [
  progress(10, 3),
  progress(25, 8),
  progress(50, 15),
  progress(75, 23),
];
const complete = ['video complete', { ...piece, position: 30 }];

// jsdom has no matchMedia; this one answers the reduced-motion query.
const reduceMotion = (media: string): MediaQueryList => ({
  matches: media.includes('prefers-reduced-motion: reduce'),
  media,
  onchange: null,
  addListener: () => {},
  removeListener: () => {},
  addEventListener: () => {},
  removeEventListener: () => {},
  dispatchEvent: () => false,
});

test.each<{
  script: string;
  /** matchMedia reports reduced motion before the player mounts. */
  reducedMotion?: boolean;
  run: (press: Press, root: HTMLElement) => void;
  expected: unknown[][];
}>([
  {
    script: 'play to the end',
    run: (press) => {
      press('Play');
      playFor(31);
    },
    expected: [start, ...marks, complete],
  },
  {
    script: 'pause at 30 percent and resume to the end',
    run: (press) => {
      press('Play');
      playFor(9);
      press('Pause');
      press('Play');
      playFor(22);
    },
    expected: [
      start,
      progress(10, 3),
      progress(25, 8),
      ['video pause', { ...piece, position: 9 }],
      progress(50, 15),
      progress(75, 23),
      complete,
    ],
  },
  {
    script: 'replay after the end',
    run: (press) => {
      press('Play');
      playFor(31);
      press('Replay');
      playFor(31);
    },
    expected: [start, ...marks, complete, start, ...marks, complete],
  },
  {
    script: 'a 2 s frame gap advances at most 250 ms',
    run: (press, root) => {
      press('Play');
      frame(0);
      frame(2000);
      expect(Number(cssValue(root, '--video-progress'))).toBeCloseTo(
        0.25 / 30,
        5,
      );
      press('Pause');
    },
    expected: [start, ['video pause', { ...piece, position: 0 }]],
  },
  {
    script: 'reduced motion sends what play to the end sends',
    reducedMotion: true,
    run: (press, root) => {
      press('Play');
      playFor(4);
      // Off centre at 4 s with motion; it really runs reduced.
      expect(cssValue(root, '--video-x')).toBe('0.5');
      playFor(27);
    },
    expected: [start, ...marks, complete],
  },
])('$script', ({ reducedMotion, run, expected }) => {
  if (reducedMotion) window.matchMedia = reduceMotion;
  const { sent, elb } = recording();
  const { press, root } = renderPlayer(elb);
  run(press, root);
  expect(sent).toStrictEqual(expected);
});

test('under reduced motion the mark stays centred while the clock runs', () => {
  window.matchMedia = reduceMotion;
  const { container, press } = renderPlayer();
  const root = container.firstElementChild;
  if (!(root instanceof HTMLElement)) throw new Error('No player.');

  press('Play');
  playFor(4);

  expect(
    ['--video-x', '--video-y'].map((name) => root.style.getPropertyValue(name)),
  ).toEqual(['0.5', '0.5']);
  expect(Number(root.style.getPropertyValue('--video-progress'))).toBeCloseTo(
    4 / 30,
  );
  expect(
    within(container).getByRole('progressbar').getAttribute('aria-valuenow'),
  ).toBe('4');
});

test('a send that fails shows why under the controls', async () => {
  const { container, press } = renderPlayer(() =>
    Promise.reject(new Error('queue closed')),
  );

  press('Play');
  await act(async () => {});

  expect(within(container).getByRole('alert').textContent).toContain(
    'Not sent: queue closed',
  );
});

// A presenter must be able to read what went wrong: the notice stays through
// later sends that work, until a new play-through starts.
test("a failed send's notice stays until the next play-through", async () => {
  let calls = 0;
  const { container, press } = renderPlayer(async () =>
    ++calls === 1
      ? { ok: false, error: 'walkerOS is not running.' }
      : { ok: true },
  );
  const notice = () => within(container).queryByRole('alert')?.textContent;

  press('Play');
  await act(async () => {});
  expect(notice()).toContain('Not sent: walkerOS is not running.');

  playFor(31);
  await act(async () => {});
  expect(notice()).toContain('Not sent: walkerOS is not running.');

  press('Replay');
  await act(async () => {});
  expect(notice()).toBeUndefined();
});
