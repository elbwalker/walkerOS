import React, { type HTMLAttributes, type ReactNode } from 'react';
import { InstallCommand } from '../atoms/InstallCommand';
import { TextLink } from '../atoms/TextLink';
import { cx } from '../cx';
import { SectionHeading } from './SectionHeading';

export interface EndCardProps extends Omit<
  HTMLAttributes<HTMLDivElement>,
  'title'
> {
  title: string;
  /** A phrase after the title in primary, on a post. */
  highlight?: string;
  /** A line under the title. */
  lead?: string;
  /** Where to try it: shown without its scheme, linked as given. */
  url?: string;
  /** A command to copy, below the link. */
  command?: string;
  /** The calls to action, a row of `Button`s, the primary first. */
  actions?: ReactNode;
  /** The brand mark above the heading, rendered by the caller. */
  logo?: ReactNode;
  /**
   * `card`: centred in the frame it fills. `post`: the closing message of a
   * post at the post's size, placed by the caller.
   */
  variant?: 'card' | 'post';
}

const SCHEME = /^https?:\/\//;

/** The closing card of a video or a post: the message, where to try it yourself, the calls to action. */
export function EndCard({
  title,
  highlight,
  lead,
  url,
  command,
  actions,
  logo,
  variant = 'card',
  className,
  ...rest
}: EndCardProps) {
  const post = variant === 'post';
  return (
    <div
      {...rest}
      className={cx(
        !post && 'elb-full-frame',
        'elb-end-card',
        post && 'elb-end-card--post',
        className,
      )}
    >
      {logo !== undefined && logo !== null && (
        <div className="elb-end-card__logo">{logo}</div>
      )}
      {post ? (
        <SectionHeading
          level={1}
          title={title}
          highlight={highlight}
          lead={lead}
        />
      ) : (
        <SectionHeading title={title} lead={lead} align="center" />
      )}
      {url !== undefined && (
        <TextLink href={url} className="elb-end-card__url">
          {url.replace(SCHEME, '')}
        </TextLink>
      )}
      {command !== undefined && <InstallCommand command={command} />}
      {actions !== undefined && actions !== null && (
        <div className="elb-end-card__actions">{actions}</div>
      )}
    </div>
  );
}
