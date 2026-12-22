import React, { type HTMLAttributes, type ReactNode } from 'react';
import { cx } from '../cx';
import { Card } from '../atoms/Card';
import { Eyebrow } from '../atoms/Eyebrow';
import { Stat } from '../atoms/Stat';

export interface CaseStat {
  value: ReactNode;
  label: ReactNode;
}

/** What kind of setup it is; `highlight` marks the one that matters most. */
export interface CaseTag {
  label: ReactNode;
  highlight?: boolean;
}

export interface CaseCardProps extends Omit<
  HTMLAttributes<HTMLDivElement>,
  'title'
> {
  label?: string;
  title: ReactNode;
  children?: ReactNode;
  /** Between the title and the text. */
  tags?: CaseTag[];
  stats?: CaseStat[];
}

/** A customer story: label, headline, tags, text and a row of stat tiles. */
export function CaseCard({
  label,
  title,
  children,
  tags,
  stats,
  className,
  ...rest
}: CaseCardProps) {
  return (
    <Card {...rest} padding="md" className={cx('elb-case-card', className)}>
      {label !== undefined && <Eyebrow variant="label">{label}</Eyebrow>}
      <h3 className="elb-case-card__title">{title}</h3>
      {tags && (
        <ul className="elb-case-card__tags">
          {tags.map((tag, index) => (
            <li
              key={index}
              className={cx(
                'elb-case-card__tag',
                tag.highlight && 'elb-case-card__tag--highlight',
              )}
            >
              {tag.label}
            </li>
          ))}
        </ul>
      )}
      {children !== undefined && (
        <p className="elb-case-card__text">{children}</p>
      )}
      {stats && (
        <div className="elb-case-card__stats">
          {stats.map((stat, index) => (
            <Stat key={index} value={stat.value}>
              {stat.label}
            </Stat>
          ))}
        </div>
      )}
    </Card>
  );
}
