import React, { type HTMLAttributes, type ReactNode } from 'react';
import { cx } from '../cx';
import { Card } from '../atoms/Card';
import { Icon } from '../atoms/Icon';

export interface ProblemCardProps extends Omit<
  HTMLAttributes<HTMLDivElement>,
  'title'
> {
  number?: string;
  title: ReactNode;
  children: ReactNode;
  /** What solves it: a checked line below a rule. */
  answer?: ReactNode;
}

/** A card naming one problem or topic: an optional number, a title, a text and an optional answer. */
export function ProblemCard({
  number,
  title,
  children,
  answer,
  className,
  ...rest
}: ProblemCardProps) {
  return (
    <Card
      {...rest}
      padding="sm"
      hover
      className={cx('elb-problem-card', className)}
    >
      <h3 className="elb-problem-card__title">
        {number !== undefined && (
          <span className="elb-problem-card__number">{number}</span>
        )}
        {title}
      </h3>
      <p className="elb-problem-card__text">{children}</p>
      {answer !== undefined && (
        <p className="elb-problem-card__answer">
          <Icon name="check" size={16} />
          <span>{answer}</span>
        </p>
      )}
    </Card>
  );
}
