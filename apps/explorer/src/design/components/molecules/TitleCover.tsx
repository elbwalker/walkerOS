import React, { type HTMLAttributes, type ReactNode } from 'react';
import { cx } from '../cx';
import { SectionHeading } from './SectionHeading';
import { StepPills } from './StepPills';

export interface TitleCoverProps extends Omit<
  HTMLAttributes<HTMLDivElement>,
  'title'
> {
  eyebrow?: string;
  title: string;
  /** A phrase after the title in primary. */
  highlight?: string;
  subtitle?: string;
  /** The steps the post or video walks through, as numbered pills below the title. */
  steps?: readonly string[];
  /** The brand mark above the heading, rendered by the caller. */
  logo?: ReactNode;
  /**
   * `card`: centred in the frame it fills. `post`: the title block of a post's
   * cover at the post's size, placed by the caller.
   */
  variant?: 'card' | 'post';
}

/** The opening card of a video or a post: logo, eyebrow, title, subtitle and steps. */
export function TitleCover({
  eyebrow,
  title,
  highlight,
  subtitle,
  steps,
  logo,
  variant = 'card',
  className,
  ...rest
}: TitleCoverProps) {
  return (
    <div
      {...rest}
      className={cx(
        variant === 'card' && 'elb-full-frame',
        'elb-title-cover',
        variant === 'post' && 'elb-title-cover--post',
        className,
      )}
    >
      {logo !== undefined && logo !== null && (
        <div className="elb-title-cover__logo">{logo}</div>
      )}
      <SectionHeading
        level={1}
        eyebrow={eyebrow}
        title={title}
        highlight={highlight}
        lead={subtitle}
      />
      {steps !== undefined && steps.length > 0 && <StepPills steps={steps} />}
    </div>
  );
}
