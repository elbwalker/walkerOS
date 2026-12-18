import { fireEvent, render, within } from '@testing-library/react';
import { templates } from '../../data';
import { TemplateGallery } from './TemplateGallery';

// The gallery, and `pick`, which clicks one Team chip.
const renderGallery = () => {
  const view = render(<TemplateGallery />);
  const pick = (option: string) =>
    fireEvent.click(
      within(view.getByRole('group', { name: 'Team' })).getByRole('checkbox', {
        name: option,
      }),
    );
  return { ...view, pick };
};

// The picks combine with OR; every team holds two templates, so no pick
// leaves the gallery empty.
it.each([
  { picks: [], shown: templates.map(({ name }) => name) },
  { picks: ['Engineering'], shown: ['Sprint planning', 'Bug tracker'] },
  {
    picks: ['Engineering', 'Operations'],
    shown: [
      'Sprint planning',
      'Bug tracker',
      'Team onboarding',
      'Event planning',
    ],
  },
])('picking $picks shows $shown', ({ picks, shown }) => {
  const { container, pick } = renderGallery();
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
  const { container, pick } = renderGallery();
  const cards = () => Array.from(container.querySelectorAll('li'));
  const before = cards();

  pick('Marketing');

  expect(container.querySelectorAll('li[hidden]')).toHaveLength(4);
  expect(cards()).toHaveLength(before.length);
  cards().forEach((card, index) => expect(card).toBe(before[index]));
});
