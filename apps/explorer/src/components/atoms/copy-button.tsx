import React from 'react';
import { Icon } from '../../design/components/atoms/Icon';
import { useCopy } from '../../design/components/atoms/useCopy';

export interface CopyButtonProps {
  /** What is copied. */
  text: string;
  /** The button's name before a copy, such as "Copy to clipboard". */
  label: string;
  className?: string;
  disabled?: boolean;
}

/**
 * An icon button that copies `text`, then says how it went: a check and
 * "Copied", or a danger icon and "Copy failed", in its title and accessible
 * name. The live region sits beside the button, since a button's content is
 * presentational for assistive technology; it takes no `status` role, so a
 * box's own status notice stays the one a role query finds.
 */
export function CopyButton({
  text,
  label,
  className,
  disabled,
}: CopyButtonProps) {
  const [state, copy] = useCopy();
  const word =
    state === 'done' ? 'Copied' : state === 'failed' ? 'Copy failed' : label;
  const icon =
    state === 'done' ? 'check' : state === 'failed' ? 'danger' : 'copy';

  return (
    <>
      <button
        type="button"
        className={className}
        title={word}
        aria-label={word}
        disabled={disabled}
        onClick={() => copy(text)}
      >
        <Icon name={icon} size={14} />
      </button>
      <span className="elb-explorer-sr-only" aria-live="polite">
        {state === 'idle' ? '' : word}
      </span>
    </>
  );
}
