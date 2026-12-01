import React, { type HTMLAttributes, type ReactNode } from 'react';
import { cx } from '../cx';

export interface PostPageProps extends HTMLAttributes<HTMLDivElement> {
  /** The brand mark at the top left, rendered by the caller. */
  logo?: ReactNode;
  /** This page's number from 1, of `pages`: the progress bar and the counter. */
  page?: number;
  pages?: number;
  /**
   * The primary glow behind the page's visual: `high` behind a cover's title,
   * `middle` behind a closing message, `low` behind a page's screens.
   */
  glow?: 'high' | 'middle' | 'low';
  /** A line at the foot of the page. */
  footer?: ReactNode;
  /** An address at the end of the foot, shown without its scheme. */
  url?: string;
  /** A pill at the bottom right that asks to go on, such as `Swipe`. */
  next?: string;
  /** The page's content, placed by the caller; it paints under the header. */
  children?: ReactNode;
}

const SCHEME = /^https?:\/\//;
const twoDigits = (n: number): string => String(n).padStart(2, '0');

/** One page of a document post or a carousel: the ground and its glow, the header with the logo, the progress and the counter, an optional foot and next pill. It fills the frame it is given. */
export function PostPage({
  logo,
  page,
  pages,
  glow,
  footer,
  url,
  next,
  children,
  className,
  ...rest
}: PostPageProps) {
  const numbered = page !== undefined && pages !== undefined;
  return (
    <div {...rest} className={cx('elb-post', className)}>
      {glow !== undefined && (
        <div
          aria-hidden="true"
          className={cx('elb-post__glow', `elb-post__glow--${glow}`)}
        />
      )}
      {children}
      <header className="elb-post__header">
        {logo !== undefined && logo !== null && (
          <div className="elb-post__logo">{logo}</div>
        )}
        {numbered && (
          <div className="elb-post__progress">
            <span className="elb-post__segments" aria-hidden="true">
              {Array.from({ length: pages }, (_, index) => (
                <span
                  key={index}
                  className={cx(
                    'elb-post__segment',
                    index < page && 'elb-post__segment--done',
                  )}
                />
              ))}
            </span>
            <span
              className="elb-post__counter"
              aria-label={`Page ${page} of ${pages}`}
            >
              {twoDigits(page)}/{twoDigits(pages)}
            </span>
          </div>
        )}
      </header>
      {(footer !== undefined || url !== undefined) && (
        <footer className="elb-post__footer">
          <span>{footer}</span>
          {url !== undefined && (
            <span className="elb-post__url">{url.replace(SCHEME, '')}</span>
          )}
        </footer>
      )}
      {next !== undefined && (
        <span className="elb-post__next">
          {next}
          <span aria-hidden="true">→</span>
        </span>
      )}
    </div>
  );
}
