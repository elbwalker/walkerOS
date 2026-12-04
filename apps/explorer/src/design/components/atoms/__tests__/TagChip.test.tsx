import React from 'react';
import { fireEvent, render } from '@testing-library/react';
import { TagChip } from '../TagChip';

test('a chip is text, and with onClick a toggle that says whether it is on', () => {
  const onClick = jest.fn();
  const { container, getByRole, rerender } = render(
    <TagChip kind="entity">1 entity</TagChip>,
  );
  expect(container.querySelector('button')).toBeNull();

  rerender(
    <TagChip kind="entity" pressed onClick={onClick}>
      Entity
    </TagChip>,
  );
  const toggle = getByRole('button', { name: 'Entity' });
  expect(toggle.getAttribute('aria-pressed')).toBe('true');
  fireEvent.click(toggle);
  expect(onClick).toHaveBeenCalledTimes(1);
});
