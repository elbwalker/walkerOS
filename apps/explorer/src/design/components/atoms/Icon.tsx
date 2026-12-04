import React, { type ReactElement, type SVGAttributes } from 'react';
import { cx } from '../cx';

export type IconName =
  | 'check'
  | 'copy'
  | 'lock'
  | 'reload'
  | 'bookmark'
  | 'warning'
  | 'success'
  | 'danger'
  | 'info'
  | 'chevron'
  | 'format'
  | 'close'
  | 'settings';

export interface IconProps extends Omit<SVGAttributes<SVGSVGElement>, 'name'> {
  name: IconName;
  size?: number;
}

/** Each glyph's grid and strokes, drawn in currentColor. */
const GLYPHS: Readonly<
  Record<IconName, { viewBox: string; strokes: ReactElement }>
> = {
  check: {
    viewBox: '0 0 16 16',
    strokes: (
      <path
        d="M3 8.5l3 3 7-7"
        fill="none"
        stroke="currentColor"
        strokeWidth={2}
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    ),
  },
  chevron: {
    viewBox: '0 0 16 16',
    strokes: (
      <path
        d="M4 6l4 4 4-4"
        fill="none"
        stroke="currentColor"
        strokeWidth={1.5}
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    ),
  },
  close: {
    viewBox: '0 0 24 24',
    strokes: (
      <g
        fill="none"
        stroke="currentColor"
        strokeWidth={2}
        strokeLinecap="round"
        strokeLinejoin="round"
      >
        <path d="M18 6 6 18" />
        <path d="m6 6 12 12" />
      </g>
    ),
  },
  copy: {
    viewBox: '0 0 24 24',
    strokes: (
      <>
        <rect
          x={9}
          y={9}
          width={12}
          height={12}
          rx={2}
          fill="none"
          stroke="currentColor"
          strokeWidth={2}
        />
        <path
          d="M5 15V5a2 2 0 0 1 2-2h10"
          fill="none"
          stroke="currentColor"
          strokeWidth={2}
        />
      </>
    ),
  },
  format: {
    viewBox: '0 0 24 24',
    strokes: (
      <g
        fill="none"
        stroke="currentColor"
        strokeWidth={2}
        strokeLinecap="round"
        strokeLinejoin="round"
      >
        <path d="M3 5h13" />
        <path d="M7 10h13" />
        <path d="M7 15h11" />
        <path d="M3 20h9" />
      </g>
    ),
  },
  lock: {
    viewBox: '0 0 24 24',
    strokes: (
      <g
        fill="none"
        stroke="currentColor"
        strokeWidth={2}
        strokeLinecap="round"
        strokeLinejoin="round"
      >
        <rect x={5} y={11} width={14} height={10} rx={2} />
        <path d="M8 11V7a4 4 0 0 1 8 0v4" />
      </g>
    ),
  },
  reload: {
    viewBox: '0 0 24 24',
    strokes: (
      <g
        fill="none"
        stroke="currentColor"
        strokeWidth={2}
        strokeLinecap="round"
        strokeLinejoin="round"
      >
        <path d="M21 4v6h-6" />
        <path d="M20.5 15a9 9 0 1 1-2.1-9.4L21 10" />
      </g>
    ),
  },
  bookmark: {
    viewBox: '0 0 24 24',
    strokes: (
      <path
        d="M6 3h12v18l-6-4-6 4z"
        fill="none"
        stroke="currentColor"
        strokeWidth={2}
        strokeLinejoin="round"
      />
    ),
  },
  warning: {
    viewBox: '0 0 24 24',
    strokes: (
      <g
        fill="none"
        stroke="currentColor"
        strokeWidth={2}
        strokeLinecap="round"
        strokeLinejoin="round"
      >
        <path d="M10.3 3.9 2.4 18a2 2 0 0 0 1.7 3h15.8a2 2 0 0 0 1.7-3L13.7 3.9a2 2 0 0 0-3.4 0z" />
        <path d="M12 9v4" />
        <path d="M12 17h.01" />
      </g>
    ),
  },
  settings: {
    viewBox: '0 0 24 24',
    strokes: (
      <g
        fill="none"
        stroke="currentColor"
        strokeWidth={2}
        strokeLinecap="round"
        strokeLinejoin="round"
      >
        <circle cx={12} cy={12} r={3} />
        <path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 0 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 0 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 0 1-2.83-2.83l.06-.06A1.65 1.65 0 0 0 4.68 15a1.65 1.65 0 0 0-1.51-1H3a2 2 0 0 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 0 1 2.83-2.83l.06.06A1.65 1.65 0 0 0 9 4.68a1.65 1.65 0 0 0 1-1.51V3a2 2 0 0 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 0 1 2.83 2.83l-.06.06A1.65 1.65 0 0 0 19.4 9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 0 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z" />
      </g>
    ),
  },
  success: {
    viewBox: '0 0 24 24',
    strokes: (
      <g
        fill="none"
        stroke="currentColor"
        strokeWidth={2}
        strokeLinecap="round"
        strokeLinejoin="round"
      >
        <circle cx={12} cy={12} r={10} />
        <path d="m9 12 2 2 4-4" />
      </g>
    ),
  },
  danger: {
    viewBox: '0 0 24 24',
    strokes: (
      <g
        fill="none"
        stroke="currentColor"
        strokeWidth={2}
        strokeLinecap="round"
        strokeLinejoin="round"
      >
        <circle cx={12} cy={12} r={10} />
        <path d="M12 8v4" />
        <path d="M12 16h.01" />
      </g>
    ),
  },
  info: {
    viewBox: '0 0 24 24',
    strokes: (
      <g
        fill="none"
        stroke="currentColor"
        strokeWidth={2}
        strokeLinecap="round"
        strokeLinejoin="round"
      >
        <circle cx={12} cy={12} r={10} />
        <path d="M12 16v-4" />
        <path d="M12 8h.01" />
      </g>
    ),
  },
};

/** The design system's line glyphs, drawn in currentColor; a check is always primary. */
export function Icon({ name, size = 16, className, ...rest }: IconProps) {
  const { viewBox, strokes } = GLYPHS[name];
  // Decorative unless the caller labels it (`aria-hidden={false}`, `aria-label`).
  return (
    <svg
      aria-hidden
      focusable={false}
      {...rest}
      width={size}
      height={size}
      className={cx('elb-icon', `elb-icon--${name}`, className)}
      viewBox={viewBox}
    >
      {strokes}
    </svg>
  );
}
