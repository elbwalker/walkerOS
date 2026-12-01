import { fireEvent, render, within } from '@testing-library/react';
import { Header } from '../../organisms/Header';

// The header owns the magnifier and where the row sits; the row is the form.
const renderHeader = () => {
  const { container } = render(<Header links={[]} controls={null} />);
  const toggle = within(container).getByRole('button', {
    name: 'Search',
    expanded: false,
  });
  return { container, toggle };
};

const openRow = (container: HTMLElement, toggle: HTMLElement) => {
  fireEvent.click(toggle);
  return within(container).getByRole('searchbox');
};

test.each([
  {
    path: 'the toggle opens the row and focuses the field',
    run: (container: HTMLElement, toggle: HTMLElement) => {
      const field = openRow(container, toggle);
      expect(toggle.getAttribute('aria-expanded')).toBe('true');
      expect(toggle.getAttribute('aria-controls')).toBe(
        within(container).getByRole('search').id,
      );
      expect(field.ownerDocument.activeElement).toBe(field);
    },
  },
  {
    path: 'Escape closes the row and returns focus to the toggle',
    run: (container: HTMLElement, toggle: HTMLElement) => {
      fireEvent.keyDown(openRow(container, toggle), { key: 'Escape' });
      expect(within(container).queryByRole('search')).toBeNull();
      expect(toggle.getAttribute('aria-expanded')).toBe('false');
      expect(toggle.ownerDocument.activeElement).toBe(toggle);
    },
  },
  {
    path: 'a submit stays on the page and keeps the term',
    run: (container: HTMLElement, toggle: HTMLElement) => {
      const field = openRow(container, toggle);
      fireEvent.change(field, { target: { value: 'tracking' } });
      const notPrevented = fireEvent.submit(
        within(container).getByRole('search'),
      );
      expect(notPrevented).toBe(false);
      expect(within(container).getByRole('searchbox')).toHaveProperty(
        'value',
        'tracking',
      );
    },
  },
])('$path', ({ run }) => {
  const { container, toggle } = renderHeader();
  run(container, toggle);
});

test('the form and its field carry the search tags, the field required', () => {
  const { container, toggle } = renderHeader();
  const field = openRow(container, toggle);
  const form = within(container).getByRole('search');
  const tags = (element: Element) =>
    element
      .getAttributeNames()
      .filter((name) => name.startsWith('data-elb'))
      .map((name) => `${name}=${element.getAttribute(name)}`);

  // The tagger writes the bare `submit` action as trigger and action.
  expect(tags(form)).toEqual([
    'data-elb=search',
    'data-elbaction=submit:submit',
  ]);
  expect(tags(field)).toEqual(['data-elb-search=term:#value']);
  expect(field).toHaveProperty('required', true);
});
