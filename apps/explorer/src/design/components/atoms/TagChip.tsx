import React, { type HTMLAttributes, type ReactNode } from 'react';
import { cx } from '../cx';

export type TagKind = 'entity' | 'action' | 'data' | 'context' | 'globals';

export interface TagChipProps extends HTMLAttributes<HTMLElement> {
  kind: TagKind;
  children: ReactNode;
  /** Whether the toggle is on; a chip with `onClick` is a toggle. */
  pressed?: boolean;
}

/** A tag kind as a pill with its colour: text, or a toggle with `onClick`. */
export function TagChip({
  kind,
  children,
  pressed = false,
  className,
  onClick,
  ...rest
}: TagChipProps) {
  const classes = cx('elb-tag-chip', `elb-tag-kind--${kind}`, className);
  const content = (
    <>
      <span className="elb-tag-chip__square" aria-hidden="true" />
      <span
        className="elb-tag-chip__label"
        data-label={typeof children === 'string' ? children : undefined}
      >
        {children}
      </span>
    </>
  );
  return onClick ? (
    <button
      {...rest}
      type="button"
      className={classes}
      aria-pressed={pressed}
      onClick={onClick}
    >
      {content}
    </button>
  ) : (
    <span {...rest} className={classes}>
      {content}
    </span>
  );
}
