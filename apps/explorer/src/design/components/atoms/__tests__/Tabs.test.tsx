import React, { useState } from 'react';
import { fireEvent, render } from '@testing-library/react';
import { Tabs } from '../Tabs';

const ITEMS = [
  { id: 'a', label: 'Alpha' },
  { id: 'b', label: 'Beta' },
  { id: 'c', label: 'Gamma' },
];

function Controlled({ initial }: { initial: string }) {
  const [value, setValue] = useState(initial);
  return <Tabs items={ITEMS} value={value} onChange={setValue} label="View" />;
}

/** Each tab as `[label, aria-selected, tabIndex]`. */
const tabs = (container: HTMLElement) =>
  Array.from(container.querySelectorAll<HTMLElement>('[role="tab"]'), (tab) => [
    tab.textContent,
    tab.getAttribute('aria-selected'),
    tab.tabIndex,
  ]);

describe('Tabs', () => {
  it('is a named tablist whose selected tab alone is selected and in the tab order', () => {
    const { container, getByRole } = render(
      <Tabs items={ITEMS} value="b" onChange={() => {}} label="View" />,
    );
    expect(getByRole('tablist', { name: 'View' })).toBeInTheDocument();
    expect(tabs(container)).toEqual([
      ['Alpha', 'false', -1],
      ['Beta', 'true', 0],
      ['Gamma', 'false', -1],
    ]);
  });

  it('keeps the first tab in the tab order when no tab matches the value', () => {
    const { container } = render(
      <Tabs items={ITEMS} value="x" onChange={() => {}} label="View" />,
    );
    expect(tabs(container)).toEqual([
      ['Alpha', 'false', 0],
      ['Beta', 'false', -1],
      ['Gamma', 'false', -1],
    ]);
  });

  it('selects a clicked tab', () => {
    const onChange = jest.fn();
    const { getByRole } = render(
      <Tabs items={ITEMS} value="a" onChange={onChange} label="View" />,
    );
    fireEvent.click(getByRole('tab', { name: 'Gamma' }));
    expect(onChange).toHaveBeenCalledWith('c');
  });

  it.each([
    ['a', 'ArrowRight', 'Beta'],
    ['c', 'ArrowRight', 'Alpha'],
    ['a', 'ArrowLeft', 'Gamma'],
    ['b', 'ArrowLeft', 'Alpha'],
    ['b', 'ArrowDown', 'Beta'],
  ])('from %s, %s selects and focuses %s', (initial, key, expected) => {
    const { getByRole } = render(<Controlled initial={initial} />);
    const start = getByRole('tab', { selected: true });
    start.focus();
    fireEvent.keyDown(start, { key });
    const target = getByRole('tab', { name: expected });
    expect(target).toHaveAttribute('aria-selected', 'true');
    expect(document.activeElement).toBe(target);
  });

  it.each([
    [false, 'Beta'],
    [true, 'Alpha'],
  ])(
    "runs the caller's onKeyDown first; preventDefault %s leaves %s selected",
    (prevent, expected) => {
      const onKeyDown = jest.fn((event: React.KeyboardEvent) => {
        if (prevent) event.preventDefault();
      });
      function WithHandler() {
        const [value, setValue] = useState('a');
        return (
          <Tabs
            items={ITEMS}
            value={value}
            onChange={setValue}
            label="View"
            onKeyDown={onKeyDown}
          />
        );
      }
      const { getByRole } = render(<WithHandler />);
      fireEvent.keyDown(getByRole('tab', { selected: true }), {
        key: 'ArrowRight',
      });
      expect(onKeyDown).toHaveBeenCalledTimes(1);
      expect(getByRole('tab', { name: expected })).toHaveAttribute(
        'aria-selected',
        'true',
      );
    },
  );
});
