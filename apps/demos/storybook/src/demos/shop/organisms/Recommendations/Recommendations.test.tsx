import { fireEvent, render } from '@testing-library/react';
import { getEvents } from '@walkeros/web-source-browser';
import { Recommendations } from './Recommendations';

// A card mounted again would register again and repeat its impression, so
// the filter hides cards in place.
test('the price filter hides the cards from 100 up and keeps every card mounted', () => {
  const { container, getByRole } = render(<Recommendations />);
  const cards = () =>
    Array.from(container.querySelectorAll('[data-elb="product"]'));
  const hiddenIds = () =>
    cards()
      .filter((card) => card.closest('[hidden]'))
      .map((card) => getEvents(card, 'impression')[0]?.data?.id);
  const before = cards();
  const filter = getByRole('checkbox', { name: 'Under €100' });

  fireEvent.click(filter);
  expect(hiddenIds()).toEqual(['rcksnck', 'prtypnts']);
  cards().forEach((card, index) => expect(card).toBe(before[index]));

  fireEvent.click(filter);
  expect(hiddenIds()).toEqual([]);
  expect(cards()).toHaveLength(before.length);
  cards().forEach((card, index) => expect(card).toBe(before[index]));
});
