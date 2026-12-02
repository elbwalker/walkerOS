import { render } from '@testing-library/react';
import { getAllEvents } from '@walkeros/web-source-browser';
import { promotion } from '../../data';
import { PromotionCard } from './PromotionCard';

// A plain property on a button would reach every event of the promotion, so
// `promotion visible` would name a button nobody clicked.
test('each promotion click names its button, and promotion visible names none', () => {
  const { container } = render(<PromotionCard {...promotion} />);

  expect(
    getAllEvents(container).map((event) => [
      `${event.entity} ${event.action}`,
      event.data?.cta,
    ]),
  ).toEqual([
    ['promotion visible', undefined],
    ['promotion click', 'Get started'],
    ['promotion click', 'Learn more'],
  ]);
});
