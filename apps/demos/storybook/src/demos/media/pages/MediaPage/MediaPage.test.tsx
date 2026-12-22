import { fireEvent, render } from '@testing-library/react';
import { testControls } from '../../../__fixtures__/controls';
import { MediaPage } from './MediaPage';

const rows = ['series', 'films', 'documentaries'];

it.each([
  { picks: [], shown: rows },
  { picks: ['Documentaries'], shown: ['documentaries'] },
  { picks: ['Documentaries', 'Series'], shown: ['series', 'documentaries'] },
  { picks: ['Movies', 'Movies'], shown: rows },
])('picking $picks shows the rows $shown', ({ picks, shown }) => {
  const { container, getByRole } = render(
    <MediaPage controls={testControls()} />,
  );
  for (const pick of picks)
    fireEvent.click(getByRole('checkbox', { name: pick }));

  expect(
    rows.filter(
      (id) => !container.querySelector(`#${id}`)?.hasAttribute('hidden'),
    ),
  ).toEqual(shown);
});
