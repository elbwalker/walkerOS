import { act, fireEvent, render } from '@testing-library/react';
import { plans } from '../../data';
import { TrialForm } from './TrialForm';

const [starter] = plans;

test('a started trial says so with its plan', () => {
  const { container, getByRole } = render(<TrialForm plan={starter} />);
  const form = container.querySelector('form');
  if (!form) throw new Error('The trial form did not render.');

  fireEvent.submit(form);
  act(() => jest.runAllTimers());

  expect(getByRole('status').textContent).toContain(
    'Your free trial of Starter has started. It runs for 14 days.',
  );
});
