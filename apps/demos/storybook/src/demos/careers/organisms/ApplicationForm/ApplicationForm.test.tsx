import { act, fireEvent, render } from '@testing-library/react';
import { jobs } from '../../data';
import { refFor } from '../../reference';
import { ApplicationForm } from './ApplicationForm';

test('a sent application says so with its reference', () => {
  const [job] = jobs;
  const { container, getByRole } = render(<ApplicationForm job={job} />);
  const form = container.querySelector('form');
  if (!form) throw new Error('The form did not open.');

  fireEvent.submit(form);
  act(() => jest.runAllTimers());

  expect(getByRole('status').textContent).toContain(
    `Thanks. Your application was sent with reference ${refFor(job.id)}.`,
  );
});
