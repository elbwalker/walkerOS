import { fireEvent, render, within } from '@testing-library/react';
import { getEvents } from '@walkeros/web-source-browser';
import { jobKeys, jobs } from '../../data';
import { JobBoard } from './JobBoard';

// The board, and `pick`, which clicks one option of one filter.
const renderBoard = () => {
  const board = render(<JobBoard />);
  const pick = (filter: string, option: string) =>
    fireEvent.click(
      within(board.getByRole('group', { name: filter })).getByRole('checkbox', {
        name: option,
      }),
    );
  return { ...board, pick };
};

// Filters combine with AND, the picks within one filter with OR; a Level chip
// is a bucket of the jobs' own levels.
it.each([
  { picks: [], shown: jobs.map(({ title }) => title) },
  {
    picks: [['Level', 'Professional']],
    shown: [
      'Data Analyst',
      'Senior Software Engineer',
      'Customer Service Agent',
      'Medical Technician',
    ],
  },
  {
    picks: [
      ['Level', 'Entry level'],
      ['Level', 'Leadership'],
    ],
    shown: [
      'Apprenticeship IT Specialist',
      'Working Student Marketing',
      'Warehouse Team Lead',
      'HR Internship (6 months)',
    ],
  },
  {
    picks: [
      ['Level', 'Professional'],
      ['Location', 'Munich'],
    ],
    shown: ['Customer Service Agent', 'Medical Technician'],
  },
  {
    picks: [
      ['Company', 'Example Health'],
      ['Location', 'Hamburg'],
    ],
    shown: [],
  },
])('picking $picks shows $shown', ({ picks, shown }) => {
  const { container, pick } = renderBoard();
  for (const [filter, option] of picks) pick(filter, option);

  expect(
    Array.from(
      container.querySelectorAll('li:not([hidden]) h3'),
      (heading) => heading.textContent,
    ),
  ).toEqual(shown);
});

test('a pick that leaves no job shows the notice, and Clear filters brings every card back', () => {
  const { container, getByRole, pick } = renderBoard();
  const cards = () => Array.from(container.querySelectorAll('li'));
  const before = cards();

  pick('Level', 'Leadership');
  pick('Location', 'Munich');
  expect(getByRole('status').textContent).toBe('No jobs match these filters.');

  fireEvent.click(getByRole('button', { name: 'Clear filters' }));
  expect(getByRole('status').textContent).toBe('');
  expect(container.querySelectorAll('li:not([hidden])')).toHaveLength(8);
  cards().forEach((card, index) => expect(card).toBe(before[index]));
});

// The button leaves with the notice, so focus must not fall to the page.
test('Clear filters returns focus to the first chip', () => {
  const { getByRole, pick } = renderBoard();
  pick('Level', 'Leadership');
  pick('Location', 'Munich');

  fireEvent.click(getByRole('button', { name: 'Clear filters' }));

  expect(document.activeElement).toBe(
    getByRole('checkbox', { name: 'Entry level' }),
  );
});

// A card mounted again would register again and repeat its `job visible`, so
// a filter hides cards in place.
test('a chip that hides cards keeps every card mounted', () => {
  const { container, pick } = renderBoard();
  const cards = () => Array.from(container.querySelectorAll('li'));
  const before = cards();

  pick('Level', 'Professional');

  expect(container.querySelectorAll('li[hidden]')).not.toHaveLength(0);
  expect(cards()).toHaveLength(before.length);
  cards().forEach((card, index) => expect(card).toBe(before[index]));
});

// The position counts in the whole list, so the eighth job stays 8 when a
// filter shows only some cards; the list comes from the list around the cards.
test('a card a filter shows keeps its full-list position and its list', () => {
  const { getByRole, pick } = renderBoard();
  const job = jobs.find(({ title }) => title === 'Medical Technician');
  if (!job) throw new Error('The jobs have no Medical Technician.');

  pick('Location', 'Munich');
  const card = getByRole('heading', { name: job.title }).closest('li');
  if (!card) throw new Error('The Medical Technician heading has no card.');

  expect(getEvents(card, 'impression')[0]?.data).toEqual({
    ...jobKeys(job),
    position: 8,
    list: 'Job board',
  });
});
