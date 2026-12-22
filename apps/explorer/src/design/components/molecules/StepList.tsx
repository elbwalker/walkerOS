import React, { type HTMLAttributes, type ReactNode } from 'react';
import { cx } from '../cx';

export interface StepListItem {
  title: ReactNode;
  content: ReactNode;
}

export interface StepListProps extends HTMLAttributes<HTMLOListElement> {
  /** The steps in order, each numbered from 01. */
  steps: ReadonlyArray<StepListItem>;
}

/** Steps as ruled rows: number, title, content. Each stands on its own. */
export function StepList({ steps, className, ...rest }: StepListProps) {
  return (
    <ol {...rest} className={cx('elb-step-list', className)}>
      {steps.map((step, index) => (
        <li key={index} className="elb-step-list__step">
          <span className="elb-step-list__number" aria-hidden="true">
            {String(index + 1).padStart(2, '0')}
          </span>
          <h3 className="elb-step-list__title">{step.title}</h3>
          <div className="elb-step-list__content">{step.content}</div>
        </li>
      ))}
    </ol>
  );
}
