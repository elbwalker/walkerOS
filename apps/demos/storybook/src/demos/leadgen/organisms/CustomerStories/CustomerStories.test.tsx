import { fireEvent, render, within } from '@testing-library/react';
import { stories } from '../../data';
import { CustomerStories } from './CustomerStories';

// The stories, and `pick`, which clicks one Industry chip.
const renderStories = () => {
  const view = render(<CustomerStories />);
  const pick = (option: string) =>
    fireEvent.click(
      within(view.getByRole('group', { name: 'Industry' })).getByRole(
        'checkbox',
        { name: option },
      ),
    );
  return { ...view, pick };
};

// The picks combine with OR; every industry holds two stories, so no pick
// leaves the list empty.
it.each([
  { picks: [], shown: stories.map(({ title }) => title) },
  {
    picks: ['Logistics'],
    shown: [
      'Palletizing at night without overtime',
      'One robot fleet for every warehouse',
    ],
  },
  {
    picks: ['Logistics', 'Food'],
    shown: [
      'Palletizing at night without overtime',
      'One robot fleet for every warehouse',
      'Packing pastries at twice the pace',
      'Picking yogurt cups in a clean room',
    ],
  },
])('picking $picks shows $shown', ({ picks, shown }) => {
  const { container, pick } = renderStories();
  for (const option of picks) pick(option);

  expect(
    Array.from(
      container.querySelectorAll('li:not([hidden]) h3'),
      (heading) => heading.textContent,
    ),
  ).toEqual(shown);
});

// A card mounted again would register again with walker.js, so a filter
// hides cards in place.
test('a chip that hides cards keeps every card mounted', () => {
  const { container, pick } = renderStories();
  const cards = () => Array.from(container.querySelectorAll('li'));
  const before = cards();

  pick('Food');

  expect(container.querySelectorAll('li[hidden]')).toHaveLength(4);
  expect(cards()).toHaveLength(before.length);
  cards().forEach((card, index) => expect(card).toBe(before[index]));
});
