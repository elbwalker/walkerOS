import React, {
  useEffect,
  useId,
  useState,
  type ButtonHTMLAttributes,
  type ReactNode,
} from 'react';
import { cx } from '../cx';
import { Button } from './Button';
import { Icon } from './Icon';
import { useCopy } from './useCopy';

export interface CopyButtonProps extends Omit<
  ButtonHTMLAttributes<HTMLButtonElement>,
  'children' | 'type'
> {
  /** What a click copies; shown in full on hover and focus. */
  text: string;
  children: ReactNode;
  /** The label for a moment after the copy: what to do next. */
  done?: string;
  /** The heading of the preview. */
  hint?: string;
}

/**
 * A primary button that copies a longer text, such as a prompt for an agent,
 * and previews it on hover and keyboard focus. Escape hides the preview. The label says
 * when the copy worked, and when the browser refused it.
 */
export function CopyButton({
  text,
  children,
  done = 'Copied',
  hint = 'Copies this text',
  className,
  onClick,
  'aria-describedby': describedBy,
  ...rest
}: CopyButtonProps) {
  const previewId = useId();
  const [state, copy] = useCopy();
  const [dismissed, setDismissed] = useState(false);
  const word =
    state === 'done' ? done : state === 'failed' ? 'Copy failed' : '';

  // On the document: a preview opened by hover has no focus to press Escape on.
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setDismissed(true);
    };
    document.addEventListener('keydown', onKeyDown);
    return () => document.removeEventListener('keydown', onKeyDown);
  }, []);

  const show = () => setDismissed(false);
  return (
    <span
      className={cx(
        'elb-copy-button',
        dismissed && 'elb-copy-button--dismissed',
      )}
      onMouseEnter={show}
      onFocus={show}
    >
      <Button
        {...rest}
        className={className}
        aria-describedby={
          describedBy ? `${previewId} ${describedBy}` : previewId
        }
        onClick={(event) => {
          copy(text);
          onClick?.(event);
        }}
      >
        <Icon
          name={
            state === 'done' ? 'check' : state === 'failed' ? 'danger' : 'copy'
          }
        />
        {word || children}
      </Button>
      <span className="elb-copy-button__status" role="status">
        {word}
      </span>
      <span id={previewId} role="tooltip" className="elb-copy-button__preview">
        <span className="elb-copy-button__card">
          <span className="elb-copy-button__hint">{hint}</span>
          {text}
        </span>
      </span>
    </span>
  );
}
