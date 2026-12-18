import { fireEvent, render, within } from '@testing-library/react';
import { getAllEvents } from '@walkeros/web-source-browser';
import { elbish, LanguageProvider } from '../../language';
import { FilterChips, toggle } from './FilterChips';

const options = [
  { value: 'series', label: 'Series' },
  { value: 'movie', label: 'Movies' },
  { value: 'documentary', label: 'Documentaries' },
];

const renderChips = (onToggle: (value: string) => void = () => {}) =>
  render(
    <FilterChips
      label="Content type"
      type="content type"
      options={options}
      selected={['movie']}
      onToggle={onToggle}
    />,
  );

test('the group is named by its label and checks the selected options', () => {
  const { getByRole } = renderChips();
  const group = getByRole('group', { name: 'Content type' });

  expect(
    within(group)
      .getAllByRole('checkbox')
      .map((box) => [box.getAttribute('value'), box.matches(':checked')]),
  ).toEqual([
    ['series', false],
    ['movie', true],
    ['documentary', false],
  ]);
});

test('clicking an option toggles its value', () => {
  const onToggle = jest.fn();
  const { getByRole } = renderChips(onToggle);

  fireEvent.click(getByRole('checkbox', { name: 'Documentaries' }));

  expect(onToggle).toHaveBeenCalledWith('documentary');
});

// A click on a chip's label also clicks its checkbox: an action on the label
// would send one pick twice.
test('the click action sits on each checkbox and nowhere else', () => {
  const { container, getAllByRole } = renderChips();

  expect(Array.from(container.querySelectorAll('[data-elbaction]'))).toEqual(
    getAllByRole('checkbox'),
  );
});

test('each option sends filter apply with the group type and its value', () => {
  const { container } = renderChips();

  expect(
    getAllEvents(container).map(({ entity, action, trigger, data }) => [
      `${entity} ${action}`,
      trigger,
      data,
    ]),
  ).toEqual(
    options.map(({ value }) => [
      'filter apply',
      'click',
      { type: 'content type', option: value },
    ]),
  );
});

test('in Elbish the words translate and the tags stay English', () => {
  const { getByRole, container } = render(
    <LanguageProvider language="elbish">
      <FilterChips
        label="Content type"
        type="content type"
        options={options}
        selected={[]}
        onToggle={() => {}}
      />
    </LanguageProvider>,
  );

  expect(getByRole('group', { name: elbish('Content type') })).toBeTruthy();
  expect(getByRole('checkbox', { name: elbish('Movies') })).toBeTruthy();
  expect(getAllEvents(container).map(({ data }) => data?.option)).toEqual([
    'series',
    'movie',
    'documentary',
  ]);
});

it.each([
  { selected: [], value: 'movie', next: ['movie'] },
  { selected: ['series'], value: 'movie', next: ['series', 'movie'] },
  { selected: ['series', 'movie'], value: 'series', next: ['movie'] },
])('toggle($selected, $value) is $next', ({ selected, value, next }) => {
  expect(toggle(selected, value)).toEqual(next);
});
