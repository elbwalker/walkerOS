import React, { useState, type HTMLAttributes, type ReactNode } from 'react';
import { CodeTokens } from '../atoms/CodeTokens';
import { Icon } from '../atoms/Icon';
import { TagChip, type TagKind } from '../atoms/TagChip';
import type { CodeToken } from '../codeTokens';
import { cx } from '../cx';

/** One tag of the tree, in the order it reads. */
export interface TagTreeRow {
  /** Unique in the tree. */
  id: string;
  kind: TagKind;
  /** How deep the tag nests; a row holds the deeper rows that follow it. */
  depth: number;
  label: string;
  /** A data tag's value. */
  value?: string;
  /** A short remark on the tag, beside its value. */
  note?: string;
  /** The event an action fires. */
  event?: string;
  /** The row's second line. */
  detail?: ReactNode;
  /** The element's markup by line; a click on the row opens it. */
  markup?: ReadonlyArray<ReadonlyArray<CodeToken>>;
}

export interface TagTreeProps extends HTMLAttributes<HTMLDivElement> {
  rows: ReadonlyArray<TagTreeRow>;
  /** What a tree without tags says. */
  emptyText?: ReactNode;
}

const COUNT_WORDS: ReadonlyArray<
  readonly [TagKind, (count: number) => string]
> = [
  ['entity', (count) => (count === 1 ? '1 entity' : `${count} entities`)],
  ['action', (count) => (count === 1 ? '1 action' : `${count} actions`)],
  ['data', (count) => `${count} data`],
  ['context', (count) => (count === 1 ? '1 context' : `${count} contexts`)],
  ['globals', (count) => `${count} globals`],
];

interface Placed {
  row: TagTreeRow;
  /** How many rows are inside it. */
  inside: number;
  /** The kinds of the rows it sits inside, outermost first. */
  rails: TagKind[];
}

function place(rows: ReadonlyArray<TagTreeRow>): Placed[] {
  const path: TagKind[] = [];
  return rows.map((row, at) => {
    path.splice(row.depth);
    const rails = [...path];
    path.push(row.kind);
    const next = rows.findIndex(
      (other, index) => index > at && other.depth <= row.depth,
    );
    return { row, rails, inside: (next < 0 ? rows.length : next) - at - 1 };
  });
}

/** The set with `id` in it, or without it when it was. */
function toggled(ids: ReadonlySet<string>, id: string): ReadonlySet<string> {
  const next = new Set(ids);
  if (!next.delete(id)) next.add(id);
  return next;
}

/**
 * A page's tags as a tree: what belongs to which entity, the events its actions
 * fire, and the globals every event gets. One row per tag, behind a rail per
 * row it sits inside; a row with tags inside folds on its own or all at once,
 * and a count per kind stands above. What is folded and open lives here: key
 * the tree by its page to start it unfolded.
 */
export function TagTree({
  rows,
  emptyText = 'No tags on this page yet.',
  className,
  ...rest
}: TagTreeProps) {
  const [folded, setFolded] = useState<ReadonlySet<string>>(new Set());
  const [open, setOpen] = useState<ReadonlySet<string>>(new Set());
  const placed = place(rows);
  const foldable = placed.filter(({ inside }) => inside > 0);
  const anyFolded = foldable.some(({ row }) => folded.has(row.id));

  let hiddenUntil = 0;
  const visible = placed.filter(({ row, inside }, at) => {
    if (at < hiddenUntil) return false;
    if (folded.has(row.id)) hiddenUntil = at + 1 + inside;
    return true;
  });

  return (
    <div {...rest} className={cx('elb-tag-tree', className)}>
      {rows.length > 0 && (
        <div className="elb-tag-tree__counts">
          {COUNT_WORDS.map(([kind, words]) => {
            const count = rows.filter((row) => row.kind === kind).length;
            if (count === 0) return null;
            return (
              <TagChip key={kind} kind={kind}>
                {words(count)}
              </TagChip>
            );
          })}
          {foldable.length > 0 && (
            <button
              type="button"
              className="elb-tag-tree__collapse"
              onClick={() =>
                setFolded(
                  new Set(anyFolded ? [] : foldable.map(({ row }) => row.id)),
                )
              }
            >
              {anyFolded ? 'Expand all' : 'Collapse all'}
            </button>
          )}
        </div>
      )}
      <ul className="elb-tag-tree__list" aria-label="Tag hierarchy">
        {rows.length === 0 && (
          <li className="elb-tag-tree__empty">{emptyText}</li>
        )}
        {visible.map(({ row, inside, rails }) => {
          const closed = inside > 0 && folded.has(row.id);
          const content = (
            <>
              <span className="elb-tag-tree__line">
                <span
                  className={`elb-tag-tree__kind elb-tag-kind--${row.kind}`}
                  data-theme="dark"
                >
                  {row.kind}
                </span>
                <span className="elb-tag-tree__label">{row.label}</span>
                {row.value !== undefined && (
                  <span className="elb-tag-tree__value">{row.value}</span>
                )}
                {row.note && (
                  <span className="elb-tag-tree__note">{row.note}</span>
                )}
                {closed && (
                  <span className="elb-tag-tree__inside">
                    {inside === 1 ? '1 tag inside' : `${inside} tags inside`}
                  </span>
                )}
                {row.event && (
                  <span className="elb-tag-tree__fires">
                    fires{' '}
                    <span className="elb-tag-tree__event">{row.event}</span>
                  </span>
                )}
              </span>
              {row.detail && (
                <span className="elb-tag-tree__detail">{row.detail}</span>
              )}
            </>
          );
          const fold = `${closed ? 'Show' : 'Hide'} what is inside ${row.label}`;
          return (
            <li key={row.id} className="elb-tag-tree__item">
              {rails.map((kind, at) => (
                <span
                  key={at}
                  className={`elb-tag-tree__rail elb-tag-kind--${kind}`}
                  aria-hidden="true"
                />
              ))}
              {inside > 0 ? (
                <button
                  type="button"
                  className="elb-tag-tree__fold"
                  aria-expanded={!closed}
                  aria-label={fold}
                  title={fold}
                  onClick={() => setFolded(toggled(folded, row.id))}
                >
                  <Icon name="chevron" size={14} />
                </button>
              ) : (
                <span className="elb-tag-tree__spacer" aria-hidden="true" />
              )}
              <div className="elb-tag-tree__cell">
                {row.markup ? (
                  <button
                    type="button"
                    className="elb-tag-tree__row"
                    aria-expanded={open.has(row.id)}
                    onClick={() => setOpen(toggled(open, row.id))}
                  >
                    {content}
                  </button>
                ) : (
                  <div className="elb-tag-tree__row">{content}</div>
                )}
                {row.markup && open.has(row.id) && (
                  <pre className="elb-tag-tree__markup" data-theme="dark">
                    {row.markup.map((line, at) => (
                      <div key={at}>
                        <CodeTokens tokens={line} />
                      </div>
                    ))}
                  </pre>
                )}
              </div>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
