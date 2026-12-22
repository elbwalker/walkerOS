import React, { useId, type ButtonHTMLAttributes } from 'react';
import { cx } from '../cx';
import { Icon } from './Icon';
import { useCopy } from './useCopy';

export interface InstallCommandProps extends Omit<
  ButtonHTMLAttributes<HTMLButtonElement>,
  'onClick' | 'type' | 'children'
> {
  /** The command shown and copied. */
  command?: string;
  /** What stands before it: `$` for a shell, `>` for an agent. Not copied. */
  prompt?: string;
}

/**
 * A copy-to-clipboard chip for a CLI command. It confirms with a check and
 * "Copied" only when the copy succeeded, and shows a danger icon and "Copy
 * failed" otherwise, in its title and its status. The button's accessible
 * name is the visible command, so speech input can target it; the action is its
 * description. The live region sits beside the button: a button's content is
 * presentational for assistive technology.
 */
export function InstallCommand({
  command = 'npm i -g @walkeros/cli',
  prompt = '$',
  className,
  title,
  'aria-describedby': describedBy,
  ...rest
}: InstallCommandProps) {
  const hintId = useId();
  const [state, copy] = useCopy();
  const word =
    state === 'done' ? 'Copied' : state === 'failed' ? 'Copy failed' : '';

  return (
    <>
      <button
        {...rest}
        aria-describedby={describedBy ? `${hintId} ${describedBy}` : hintId}
        title={word || title}
        type="button"
        className={cx('elb-cmd', className)}
        onClick={() => copy(command)}
      >
        <span>
          <span className="elb-cmd__prompt" aria-hidden="true">
            {prompt}{' '}
          </span>
          {command}
        </span>
        <span
          className={cx(
            'elb-cmd__icon',
            state === 'done' && 'elb-cmd__icon--done',
            state === 'failed' && 'elb-cmd__icon--failed',
          )}
        >
          <Icon
            name={
              state === 'done'
                ? 'check'
                : state === 'failed'
                  ? 'danger'
                  : 'copy'
            }
          />
        </span>
      </button>
      <span id={hintId} hidden>
        Copy install command
      </span>
      <span className="elb-cmd__status" role="status">
        {word}
      </span>
    </>
  );
}
