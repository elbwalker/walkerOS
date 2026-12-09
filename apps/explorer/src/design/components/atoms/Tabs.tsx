import React, {
  type HTMLAttributes,
  type KeyboardEvent,
  type ReactNode,
} from 'react';
import { cx } from '../cx';

export interface TabsItem<T extends string = string> {
  id: T;
  label: ReactNode;
}

export interface TabsProps<T extends string = string> extends Omit<
  HTMLAttributes<HTMLDivElement>,
  'onChange'
> {
  items: ReadonlyArray<TabsItem<T>>;
  /** The id of the selected tab. */
  value: T;
  onChange: (id: T) => void;
  /** The tablist's accessible name. */
  label: string;
}

const STEP: Readonly<Record<string, number>> = { ArrowLeft: -1, ArrowRight: 1 };

/**
 * A row of tabs: the tablist only, the panels stay the caller's. The selected
 * tab carries an edge and `aria-selected`; Left and Right select and focus the
 * previous or next tab, wrapping at both ends.
 */
export function Tabs<T extends string = string>({
  items,
  value,
  onChange,
  label,
  className,
  onKeyDown: onCallerKeyDown,
  ...rest
}: TabsProps<T>) {
  // Without a match the first tab keeps the tablist in the tab order.
  const current = Math.max(
    0,
    items.findIndex((item) => item.id === value),
  );

  // The caller's handler runs first and can take the key with preventDefault.
  const onKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    onCallerKeyDown?.(event);
    if (event.defaultPrevented) return;
    const step = STEP[event.key];
    if (!step) return;
    const next = (current + step + items.length) % items.length;
    const item = items[next];
    if (!item) return;
    event.preventDefault();
    onChange(item.id);
    event.currentTarget
      .querySelectorAll<HTMLButtonElement>('[role="tab"]')
      [next]?.focus();
  };

  return (
    <div
      aria-label={label}
      {...rest}
      role="tablist"
      className={cx('elb-tabs', className)}
      onKeyDown={onKeyDown}
    >
      {items.map((item, index) => (
        <button
          key={item.id}
          type="button"
          role="tab"
          className="elb-tabs__tab"
          aria-selected={item.id === value}
          tabIndex={index === current ? 0 : -1}
          onClick={() => onChange(item.id)}
        >
          {item.label}
        </button>
      ))}
    </div>
  );
}
