import React from 'react';
import { act, fireEvent, render } from '@testing-library/react';
import { CopyButton } from '../CopyButton';
import { PROBE } from '../../__tests__/passThrough';

const TEXT = 'Set up walkerOS for this project.';

// The clipboard promise settles in a microtask; act flushes the state update.
async function settle(): Promise<void> {
  await act(async () => {
    for (let i = 0; i < 5; i++) await Promise.resolve();
  });
}

function useClipboard(writeText: (text: string) => Promise<void>): void {
  Object.assign(navigator, { clipboard: { writeText } });
}

describe('CopyButton', () => {
  const clipboard = navigator.clipboard;

  afterEach(() => {
    Object.assign(navigator, { clipboard });
  });

  it('gives its button the attributes it does not own and describes it by the text', () => {
    const { getByText } = render(
      <CopyButton text={TEXT} data-alstaction={PROBE['data-alstaction']}>
        Copy setup prompt
      </CopyButton>,
    );
    const button = getByText('Copy setup prompt');
    expect(button.tagName).toBe('BUTTON');
    expect(button.getAttribute('type')).toBe('button');
    expect(button.getAttribute('data-alstaction')).toBe('click:probe');
    expect(button).toHaveAccessibleDescription(`Copies this text ${TEXT}`);
  });

  it('copies the text and says what to do next', async () => {
    const writeText = jest.fn((_text: string) => Promise.resolve());
    useClipboard(writeText);
    const { getByRole } = render(
      <CopyButton text={TEXT} done="Copied. Paste it into your agent">
        Copy setup prompt
      </CopyButton>,
    );
    fireEvent.click(getByRole('button'));
    await settle();
    expect(writeText).toHaveBeenCalledWith(TEXT);
    expect(getByRole('button').textContent).toBe(
      'Copied. Paste it into your agent',
    );
    expect(getByRole('status').textContent).toBe(
      'Copied. Paste it into your agent',
    );
  });

  it('says so when the browser refuses the clipboard', async () => {
    useClipboard(() => Promise.reject(new Error('denied')));
    const { getByRole } = render(
      <CopyButton text={TEXT}>Copy setup prompt</CopyButton>,
    );
    fireEvent.click(getByRole('button'));
    await settle();
    expect(getByRole('button').textContent).toBe('Copy failed');
    expect(getByRole('status').textContent).toBe('Copy failed');
  });

  // Pressed anywhere: a preview opened by hover leaves the focus elsewhere.
  it('hides the preview on Escape until it is asked for again', () => {
    const { container } = render(
      <CopyButton text={TEXT}>Copy setup prompt</CopyButton>,
    );
    const root = container.firstElementChild;
    if (!root) throw new Error('nothing rendered');
    fireEvent.mouseEnter(root);
    fireEvent.keyDown(document.body, { key: 'Escape' });
    expect(root).toHaveClass('elb-copy-button--dismissed');
    fireEvent.mouseEnter(root);
    expect(root).not.toHaveClass('elb-copy-button--dismissed');
  });
});
