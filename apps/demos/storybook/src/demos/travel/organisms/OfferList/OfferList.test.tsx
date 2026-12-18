import { fireEvent, render, within } from '@testing-library/react';
import { getEvents } from '@walkeros/web-source-browser';
import { offerKeys, offers } from '../../data';
import { OfferList } from './OfferList';

// The list, and `pick`, which clicks one Location chip.
const renderList = () => {
  const view = render(<OfferList />);
  const pick = (option: string) =>
    fireEvent.click(
      within(view.getByRole('group', { name: 'Location' })).getByRole(
        'checkbox',
        { name: option },
      ),
    );
  return { ...view, pick };
};

// The picks combine with OR; every city holds two offers, so no pick leaves
// the list empty.
it.each([
  { picks: [], shown: offers.map(({ title }) => title) },
  { picks: ['Lisbon'], shown: ['City walking tour', 'Lisbon city break'] },
  {
    picks: ['Lisbon', 'Vienna'],
    shown: [
      'City walking tour',
      'Lisbon city break',
      'Coffee house walk',
      'Vienna city break',
    ],
  },
])('picking $picks shows $shown', ({ picks, shown }) => {
  const { container, pick } = renderList();
  for (const option of picks) pick(option);

  expect(
    Array.from(
      container.querySelectorAll('li:not([hidden]) h3'),
      (heading) => heading.textContent,
    ),
  ).toEqual(shown);
});

// A card mounted again would register again and repeat its `offer visible`,
// so a filter hides cards in place.
test('a chip that hides cards keeps every card mounted', () => {
  const { container, pick } = renderList();
  const cards = () => Array.from(container.querySelectorAll('li'));
  const before = cards();

  pick('Lisbon');

  expect(container.querySelectorAll('li[hidden]')).toHaveLength(4);
  expect(cards()).toHaveLength(before.length);
  cards().forEach((card, index) => expect(card).toBe(before[index]));
});

// The position counts in the whole list, so the sixth offer stays 6 when a
// filter shows only some cards; the list comes from the list around the cards.
test('a card a filter shows keeps its full-list position and its list', () => {
  const { getByRole, pick } = renderList();
  const offer = offers.find(({ title }) => title === 'Copenhagen city break');
  if (!offer) throw new Error('The offers have no Copenhagen city break.');

  pick('Copenhagen');
  const card = getByRole('heading', { name: offer.title }).closest('li');
  if (!card) throw new Error('The Copenhagen city break heading has no card.');

  expect(getEvents(card, 'impression')[0]?.data).toEqual({
    ...offerKeys(offer),
    position: 6,
    list: 'Offers',
  });
});
