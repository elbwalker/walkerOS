import React from 'react';
import { act, fireEvent, render } from '@testing-library/react';
import { CopyButton } from '../copy-button';

// The clipboard promise settles in a microtask; act flushes the state update.
async function settle(): Promise<void> {
  await act(async () => {
    for (let i = 0; i < 5; i++) await Promise.resolve();
  });
}

describe('CopyButton', () => {
  const clipboard = navigator.clipboard;

  afterEach(() => {
    Object.assign(navigator, { clipboard });
  });

  // A copy that failed silently, or showed the check, would tell the reader
  // something that did not happen.
  it.each<[string, () => Promise<void>, string, string]>([
    [
      'the clipboard takes the text',
      () => Promise.resolve(),
      'check',
      'Copied',
    ],
    [
      'the clipboard refuses it',
      () => Promise.reject(new Error('denied')),
      'danger',
      'Copy failed',
    ],
  ])(
    'when %s, says so with an icon and a word',
    async (_case, result, icon, word) => {
      const writeText = jest.fn((_text: string) => result());
      Object.assign(navigator, { clipboard: { writeText } });
      const { container, getByRole } = render(
        <CopyButton text="{}" label="Copy to clipboard" />,
      );
      const button = getByRole('button', { name: 'Copy to clipboard' });
      expect(button).toHaveAttribute('title', 'Copy to clipboard');

      fireEvent.click(button);
      await settle();

      expect(writeText).toHaveBeenCalledWith('{}');
      expect(button).toHaveAccessibleName(word);
      expect(button).toHaveAttribute('title', word);
      expect(container.querySelector('[aria-live="polite"]')).toHaveTextContent(
        word,
      );
      expect(container.querySelector('svg')).toHaveClass(`elb-icon--${icon}`);
    },
  );
});
