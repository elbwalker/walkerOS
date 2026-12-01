import React from 'react';

export interface WalkerosMarkProps {
  className?: string;
  /** Names the mark for assistive tech; without one it is decorative. */
  title?: string;
}

/**
 * The walkerOS mark, the three slanted bars of
 * `design/assets/Logos/walkerOS-mark.svg`, drawn inline in `currentColor`, so
 * the caller's text colour inks it and the caller's size scales it. Inline
 * rather than an `<img>` of the file: a bundler turns a file this small into
 * a data URI.
 */
export function WalkerosMark({ className, title }: WalkerosMarkProps) {
  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      viewBox="0 0 216.28 157.85"
      fill="currentColor"
      className={className}
      {...(title ? { role: 'img' } : { 'aria-hidden': true })}
      focusable="false"
    >
      {title && <title>{title}</title>}
      <path d="M52.5,157.34l22.07.5c12.55.29,24-7.12,28.89-18.67l25.82-59.73-22.07-.5c-12.55-.29-24,7.12-28.89,18.67l-25.82,59.73Z" />
      <path d="M0,157.34l22.07.5c12.55.29,24-7.12,28.89-18.67L112.01.51,89.94,0c-12.55-.29-24,7.12-28.89,18.67L0,157.34Z" />
      <path d="M104.27,157.34l22.07.5c12.55.29,24-7.12,28.89-18.67L216.28.51,194.21,0c-12.55-.29-24,7.12-28.89,18.67l-61.05,138.66Z" />
    </svg>
  );
}
