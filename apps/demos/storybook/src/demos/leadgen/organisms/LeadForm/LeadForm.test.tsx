import { act, fireEvent, render } from '@testing-library/react';
import { getEvents } from '@walkeros/web-source-browser';
import { contactForm, leadIdFor, leadValue } from '../../data';
import { LeadForm } from './LeadForm';

const leadId = leadIdFor(contactForm.id);

// Before a choice the request has no type at all: the tagger would write an
// unset key as the text "undefined", which the contract accepts.
it.each([
  { choice: undefined, data: { id: leadId, ...leadValue } },
  { choice: 'demo', data: { id: leadId, type: 'demo', ...leadValue } },
  { choice: 'quote', data: { id: leadId, type: 'quote', ...leadValue } },
  { choice: 'contact', data: { id: leadId, type: 'contact', ...leadValue } },
])(
  'the request type is the visitor choice $choice, and none before one',
  ({ choice, data }) => {
    const { container, getByRole } = render(<LeadForm />);
    const form = container.querySelector('form');
    if (!form) throw new Error('The lead form did not render.');
    if (choice)
      fireEvent.change(
        getByRole('combobox', { name: 'What can we do for you?' }),
        { target: { value: choice } },
      );

    expect(getEvents(form, 'submit')[0]?.data).toEqual(data);
  },
);

test('the lead nests its form', () => {
  const { container } = render(<LeadForm />);
  const form = container.querySelector('form');
  if (!form) throw new Error('The lead form did not render.');

  expect(getEvents(form, 'submit')[0]?.nested).toEqual([
    expect.objectContaining({ entity: 'form', data: contactForm }),
  ]);
});

test('a sent request says so with its lead id', () => {
  const { container, getByRole } = render(<LeadForm />);
  const form = container.querySelector('form');
  if (!form) throw new Error('The lead form did not render.');

  fireEvent.submit(form);
  act(() => jest.runAllTimers());

  expect(getByRole('status').textContent).toContain(
    `Thanks. Your request was sent with reference ${leadId}.`,
  );
});
