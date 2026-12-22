import React from 'react';
import { CodeTokens } from '../../atoms/CodeTokens';
import { cx } from '../../cx';
import type { DiffLine } from '../data/agent-setup';
import { tokenizeCode } from './format';

/** A flow file's change: added lines lead with a plus on a tinted ground. */
export function CodeDiff({
  title,
  lines,
}: {
  title?: string;
  lines: readonly DiffLine[];
}) {
  return (
    <div className="elb-viz-diff">
      {title !== undefined && (
        <div className="elb-viz-diff__title">{title}</div>
      )}
      <div className="elb-viz-diff__code">
        {lines.map((line, index) => (
          <div
            key={index}
            className={cx(
              'elb-viz-diff__line',
              line.added && 'elb-viz-diff__line--added',
            )}
          >
            <span className="elb-viz-diff__sign">
              {line.added ? '+ ' : '  '}
            </span>
            <CodeTokens tokens={tokenizeCode(line.code)} />
          </div>
        ))}
      </div>
    </div>
  );
}
