import type { TagKind } from '@walkeros/explorer/design/components';
import { Button, TagChip } from '@walkeros/explorer/design/components';
import React from 'react';
import type { HighlightKind } from '../utils/eventColors';

interface ToolbarProps {
  /** The tab's own action. */
  action?: { label: string; onClick: () => void };
  highlights: Record<HighlightKind, boolean>;
  toggleHighlight: (type: HighlightKind) => void;
}

const HIGHLIGHTS: Array<{ type: HighlightKind; kind: TagKind; label: string }> =
  [
    { type: 'globals', kind: 'globals', label: 'Globals' },
    { type: 'context', kind: 'context', label: 'Context' },
    { type: 'entity', kind: 'entity', label: 'Entity' },
    { type: 'property', kind: 'data', label: 'Property' },
    { type: 'action', kind: 'action', label: 'Action' },
  ];

/** The row over a tab's content: its action and what the story highlights. */
export const Toolbar: React.FC<ToolbarProps> = ({
  action,
  highlights,
  toggleHighlight,
}) => (
  <div className="elb-addon-toolbar">
    {action && (
      <Button
        variant="secondary"
        className="elb-addon-button"
        onClick={action.onClick}
      >
        {action.label}
      </Button>
    )}
    <div className="elb-addon-highlights" role="group" aria-label="Highlight">
      <span className="elb-addon-label">Highlight</span>
      {HIGHLIGHTS.map(({ type, kind, label }) => (
        <TagChip
          key={type}
          kind={kind}
          pressed={highlights[type]}
          onClick={() => toggleHighlight(type)}
        >
          {label}
        </TagChip>
      ))}
    </div>
  </div>
);
