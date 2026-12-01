import React, { type HTMLAttributes } from 'react';
import { cx } from '../cx';

export interface StepPillsProps extends HTMLAttributes<HTMLOListElement> {
  /** The steps in order, each numbered from 01. */
  steps: readonly string[];
  /**
   * The step a page is on, from 0: the steps read as a stepper, that step
   * filled and arrows between. Absent: the steps as an overview.
   */
  current?: number;
}

const numbered = (index: number): string => String(index + 1).padStart(2, '0');

/** Numbered step pills: an overview of the steps, or a stepper on one of them. */
export function StepPills({
  steps,
  current,
  className,
  ...rest
}: StepPillsProps) {
  const stepper = current !== undefined;
  return (
    <ol
      {...rest}
      className={cx(
        'elb-step-pills',
        stepper && 'elb-step-pills--stepper',
        className,
      )}
    >
      {steps.map((step, index) => (
        <li key={index} className="elb-step-pills__step">
          {stepper && index > 0 && (
            <span className="elb-step-pills__arrow" aria-hidden="true">
              →
            </span>
          )}
          <span
            className={cx(
              'elb-step-pills__pill',
              index === current && 'elb-step-pills__pill--current',
            )}
            aria-current={index === current ? 'step' : undefined}
          >
            <span className="elb-step-pills__number">{numbered(index)}</span>
            {step}
          </span>
        </li>
      ))}
    </ol>
  );
}
