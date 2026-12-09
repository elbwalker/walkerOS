import React from 'react';
import { fireEvent, render } from '@testing-library/react';
import { tok } from '../../codeTokens';
import { TagTree, type TagTreeRow } from '../TagTree';

const ROWS: TagTreeRow[] = [
  { id: 'globals', kind: 'globals', depth: 0, label: 'pagegroup: shop' },
  {
    id: 'product',
    kind: 'entity',
    depth: 0,
    label: 'product',
    markup: [[tok('<div data-elb="product">', 'text')]],
  },
  {
    id: 'id',
    kind: 'data',
    depth: 1,
    label: 'id',
    value: '42',
    note: 'scoped',
  },
  {
    id: 'add',
    kind: 'action',
    depth: 1,
    label: 'click → add',
    event: 'product add',
  },
];

const labels = (container: HTMLElement) =>
  [...container.querySelectorAll('.elb-tag-tree__label')].map(
    (label) => label.textContent,
  );

test('a fold hides what is inside and says how much', () => {
  const { container, getByRole, getByText } = render(<TagTree rows={ROWS} />);
  expect(labels(container)).toEqual([
    'pagegroup: shop',
    'product',
    'id',
    'click → add',
  ]);

  fireEvent.click(getByRole('button', { name: /inside product/ }));
  expect(labels(container)).toEqual(['pagegroup: shop', 'product']);
  expect(getByText('2 tags inside')).toBeTruthy();

  fireEvent.click(getByRole('button', { name: 'Expand all' }));
  expect(labels(container)).toHaveLength(4);
});

test('the counts name each kind present, and a row its value, note and event', () => {
  const { container, getByText } = render(<TagTree rows={ROWS} />);
  expect(
    [...container.querySelectorAll('.elb-tag-chip')].map(
      (count) => count.textContent,
    ),
  ).toEqual(['1 entity', '1 action', '1 data', '1 globals']);
  expect(getByText('42')).toBeTruthy();
  expect(getByText('scoped')).toBeTruthy();
  expect(getByText('product add')).toBeTruthy();
});

test('a row with markup opens and closes it', () => {
  const { getByRole, getByText, queryByText } = render(<TagTree rows={ROWS} />);
  const row = getByRole('button', { name: /^entity/ });
  expect(row.getAttribute('aria-expanded')).toBe('false');
  fireEvent.click(row);
  expect(getByText('<div data-elb="product">')).toBeTruthy();
  fireEvent.click(row);
  expect(queryByText('<div data-elb="product">')).toBeNull();
});

test('a tree without tags says so', () => {
  const { getByText } = render(<TagTree rows={[]} emptyText="No tags here." />);
  expect(getByText('No tags here.')).toBeTruthy();
});
