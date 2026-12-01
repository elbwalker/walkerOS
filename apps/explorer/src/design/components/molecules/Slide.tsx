import React, { type HTMLAttributes, type ReactNode } from 'react';
import { Text } from '../atoms/Text';
import { cx } from '../cx';
import { SectionHeading } from './SectionHeading';
import { StepPills } from './StepPills';

export interface SlideProps extends HTMLAttributes<HTMLDivElement> {
  eyebrow?: string;
  headline: string;
  /** Text as a paragraph, or the caller's own blocks (a CheckList). */
  body?: ReactNode;
  /** A part or a screen beside the text, in a second column. */
  visual?: ReactNode;
  /** The steps of the post, as a stepper above the headline, with `current` filled. */
  steps?: readonly string[];
  /** The step this slide is on, from 0. */
  current?: number;
  /**
   * `card`: centred in the frame it fills, the visual beside the text. `post`:
   * the text block of a post page at the post's size, placed by the caller,
   * which also places the page's screens.
   */
  variant?: 'card' | 'post';
}

/** One slide of a carousel or a document post: the steps, a headline, its body, and an optional visual beside them. */
export function Slide({
  eyebrow,
  headline,
  body,
  visual,
  steps,
  current,
  variant = 'card',
  className,
  ...rest
}: SlideProps) {
  const post = variant === 'post';
  const copy = (
    <div className="elb-slide__copy">
      {steps !== undefined && steps.length > 0 && (
        <div className="elb-slide__steps">
          <StepPills steps={steps} current={current} />
        </div>
      )}
      <SectionHeading eyebrow={eyebrow} title={headline} />
      {body !== undefined &&
        body !== null &&
        (post && typeof body === 'string' ? (
          <p className="elb-slide__lead">{body}</p>
        ) : (
          <div className="elb-slide__body">
            {typeof body === 'string' ? <Text size="lg">{body}</Text> : body}
          </div>
        ))}
    </div>
  );
  const hasVisual = visual !== undefined && visual !== null;
  return (
    <div
      {...rest}
      className={cx(
        !post && 'elb-full-frame',
        'elb-slide',
        hasVisual && !post && 'elb-slide--visual',
        post && 'elb-slide--post',
        className,
      )}
    >
      {copy}
      {hasVisual && <div className="elb-slide__visual">{visual}</div>}
    </div>
  );
}
