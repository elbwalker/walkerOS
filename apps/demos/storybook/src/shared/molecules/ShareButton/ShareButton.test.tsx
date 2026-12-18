import { fireEvent, render } from '@testing-library/react';
import { ShareButton } from './ShareButton';

const setClipboard = (clipboard?: Pick<Clipboard, 'writeText'>) =>
  Object.defineProperty(window.navigator, 'clipboard', {
    value: clipboard,
    configurable: true,
  });

afterEach(() => {
  Reflect.deleteProperty(window.navigator, 'clipboard');
  window.history.replaceState(null, '', '/');
});

it.each([
  {
    when: 'the copy works',
    clipboard: { writeText: () => Promise.resolve() },
    role: 'status',
    status: 'Link copied',
  },
  {
    when: 'the copy is refused',
    clipboard: {
      writeText: () => Promise.reject(new Error('Write permission denied.')),
    },
    role: 'alert',
    status: 'Link not copied: Write permission denied.',
  },
  {
    when: 'the browser has no clipboard',
    clipboard: undefined,
    role: 'alert',
    status: 'Link not copied: this browser offers no clipboard here.',
  },
])('when $when, Share says "$status"', async ({ clipboard, role, status }) => {
  setClipboard(clipboard);
  const { findByRole, getByRole } = render(<ShareButton hash="watch" />);

  fireEvent.click(getByRole('button', { name: 'Share' }));

  expect((await findByRole(role)).textContent).toBe(status);
});

it('copies the link to the anchor on this page, without the search', () => {
  // Never settles, so no status renders after the test ends.
  const writeText = jest.fn(() => new Promise<void>(() => {}));
  setClipboard({ writeText });
  window.history.replaceState(null, '', '/media/?user=lisa');
  const { getByRole } = render(<ShareButton hash="watch" />);

  fireEvent.click(getByRole('button', { name: 'Share' }));

  expect(writeText).toHaveBeenCalledWith(
    `${window.location.origin}/media/#watch`,
  );
});
