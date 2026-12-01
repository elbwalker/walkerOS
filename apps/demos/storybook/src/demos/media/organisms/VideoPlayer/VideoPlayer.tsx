import { useEffect, useEffectEvent, useRef, useState } from 'react';
import { WalkerosMark } from '@walkeros/explorer/design/components';
import { Icon, type IconName } from '../../../../shared/atoms/Icon';
import type { DemoControls } from '../../../../shared/controls';
import { useText } from '../../../../shared/language';
import { StatusMessage } from '../../../../shared/molecules/StatusMessage';

export interface PlayerVideo {
  id: string;
  title: string;
  /** Length in seconds. */
  duration: number;
}

export interface VideoPlayerProps {
  video: PlayerVideo;
  /** The page's elb: a player's API calls it, as real players are wired. */
  elb: DemoControls['elb'];
}

type Status = 'idle' | 'playing' | 'paused' | 'ended';

// The progress marks GA4's enhanced measurement knows, in percent.
const marks = [10, 25, 50, 75];
// A stalled tab or a long frame pauses the clock instead of skipping marks.
const maxFrameMs = 250;
// Edge to edge in 5 s across and 3 s down, both starting at the centre.
const tri = (p: number) => 1 - Math.abs((p % 2) - 1);

const toggleLabels: Record<Status, string> = {
  idle: 'Play',
  playing: 'Pause',
  paused: 'Play',
  ended: 'Replay',
};

const toggleIcons: Record<Status, IconName> = {
  idle: 'play',
  playing: 'pause',
  paused: 'play',
  ended: 'replay',
};

const clockText = (seconds: number) =>
  `${Math.floor(seconds / 60)}:${String(Math.floor(seconds % 60)).padStart(2, '0')}`;

/** Live `prefers-reduced-motion`; jsdom and old browsers have no matchMedia. */
function useReducedMotion(): boolean {
  const query = '(prefers-reduced-motion: reduce)';
  const [reduce, setReduce] = useState(
    () => window.matchMedia?.(query).matches ?? false,
  );
  useEffect(() => {
    const list = window.matchMedia?.(query);
    if (!list) return;
    const onChange = () => setReduce(list.matches);
    list.addEventListener('change', onChange);
    return () => list.removeEventListener('change', onChange);
  }, []);
  return reduce;
}

/**
 * A lean player with no media file: the walkerOS mark bounces across a dark
 * stage for the video's length. Its clock is the playback position: one
 * animation frame loop adds each frame's time while playing and moves the
 * mark from it, so pause freezes it and replay repeats it. Under reduced
 * motion the mark stays in the centre and the clock, the bar and the events
 * run as before. The player sends `video start` on the first play of a
 * play-through, `video progress` at 10, 25, 50 and 75 percent once each,
 * `video pause` on a pause and `video complete` at the end; a send that does
 * not reach walkerOS shows under the controls.
 */
export const VideoPlayer = ({ video, elb }: VideoPlayerProps) => {
  const t = useText();
  const reduceMotion = useReducedMotion();
  const [status, setStatus] = useState<Status>('idle');
  const [second, setSecond] = useState(0);
  const [notice, setNotice] = useState<string>();
  const rootRef = useRef<HTMLDivElement>(null);
  const clockRef = useRef(0);
  const sentMarksRef = useRef(new Set<number>());
  const { id, title, duration } = video;

  // A failure stays shown until the next play-through starts, so a later
  // send that works never hides it before a presenter can read it.
  const send = (name: string, data: { position: number; percent?: number }) => {
    elb(name, { id, title, duration, ...data }).then(
      (result) => {
        if (!result.ok)
          setNotice(
            `Not sent: ${result.error ?? 'walkerOS rejected the event.'}`,
          );
      },
      (error: unknown) =>
        setNotice(
          `Not sent: ${error instanceof Error ? error.message : String(error)}`,
        ),
    );
  };

  // Unitless custom properties on the root; CSS places the mark and fills
  // the bar from them, so a frame touches no React state.
  const paint = (position: number) => {
    const style = rootRef.current?.style;
    if (!style) return;
    const seconds = reduceMotion ? 0 : position;
    style.setProperty(
      '--video-x',
      String(reduceMotion ? 0.5 : tri(seconds / 5 + 0.5)),
    );
    style.setProperty(
      '--video-y',
      String(reduceMotion ? 0.5 : tri(seconds / 3 + 0.5)),
    );
    style.setProperty('--video-progress', String(position / duration));
  };

  const onFrame = useEffectEvent((frameSeconds: number) => {
    const position = Math.min(clockRef.current + frameSeconds, duration);
    clockRef.current = position;
    paint(position);
    setSecond(Math.floor(position));
    for (const mark of marks) {
      const at = (mark / 100) * duration;
      if (position < at || sentMarksRef.current.has(mark)) continue;
      sentMarksRef.current.add(mark);
      send('video progress', { percent: mark, position: Math.round(at) });
    }
    if (position >= duration) {
      setStatus('ended');
      send('video complete', { position: duration });
    }
  });

  useEffect(() => {
    if (status !== 'playing') return;
    let last: number | undefined;
    let frame = window.requestAnimationFrame(function tick(now: number) {
      const gap = last === undefined ? 0 : Math.min(now - last, maxFrameMs);
      last = now;
      onFrame(gap / 1000);
      if (clockRef.current < duration)
        frame = window.requestAnimationFrame(tick);
    });
    return () => window.cancelAnimationFrame(frame);
  }, [status, duration]);

  // The mark sits where the clock says when motion is switched on or off.
  useEffect(() => {
    paint(clockRef.current);
  });

  const toggle = () => {
    if (status === 'playing') {
      setStatus('paused');
      send('video pause', { position: Math.round(clockRef.current) });
      return;
    }
    if (status === 'idle' || status === 'ended') {
      clockRef.current = 0;
      sentMarksRef.current = new Set();
      setNotice(undefined);
      setSecond(0);
      paint(0);
      send('video start', { position: 0 });
    }
    setStatus('playing');
  };

  const label = t(toggleLabels[status]);

  return (
    <div
      ref={rootRef}
      className="[--video-progress:0] [--video-x:0.5] [--video-y:0.5]"
    >
      {/* A press on the stage toggles too; the keyboard has one stop, the button. */}
      <div
        data-theme="dark"
        onClick={toggle}
        className="relative aspect-video cursor-pointer overflow-hidden rounded-lg border border-border bg-bg"
      >
        <WalkerosMark className="absolute top-0 left-0 w-1/5 translate-x-[calc(var(--video-x)*400%)] translate-y-[calc(var(--video-y)*285.4%)] text-primary" />
      </div>
      <div className="mt-3 flex items-center gap-3">
        <button
          type="button"
          aria-label={label}
          title={label}
          onClick={toggle}
          className="inline-flex items-center justify-center rounded-full p-2 text-fg transition hover:bg-surface-2"
        >
          <Icon name={toggleIcons[status]} className="size-6" />
        </button>
        <div
          role="progressbar"
          aria-label={t('Playback')}
          aria-valuemin={0}
          aria-valuemax={duration}
          aria-valuenow={second}
          aria-valuetext={`${clockText(second)} of ${clockText(duration)}`}
          className="h-1.5 flex-1 overflow-hidden rounded-full bg-surface-2"
        >
          <div className="h-full w-[calc(var(--video-progress)*100%)] bg-primary" />
        </div>
        <span className="font-mono text-small text-fg-2 tabular-nums">
          {clockText(second)} / {clockText(duration)}
        </span>
      </div>
      {notice && (
        // A system notice, never translated: what went wrong stays readable.
        <StatusMessage
          tone="warning"
          variant="small"
          role="alert"
          className="mt-2"
        >
          {notice}
        </StatusMessage>
      )}
    </div>
  );
};
