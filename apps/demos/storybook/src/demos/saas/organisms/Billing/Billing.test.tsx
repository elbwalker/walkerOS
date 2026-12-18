import { act, fireEvent, render } from '@testing-library/react';
import { getEvents } from '@walkeros/web-source-browser';
import { defaultPlan, plans, subscription } from '../../data';
import { Billing } from './Billing';

const [starter] = plans;

// Billing after "Start subscription", and its two `subscription` scopes.
const renderSubscribed = () => {
  const view = render(<Billing plan={defaultPlan} />);
  fireEvent.click(view.getByRole('button', { name: 'Start subscription' }));
  const box = view.container.querySelector(
    '[data-elbaction="impression:start"]',
  );
  const form = view.container.querySelector('form');
  if (!box || !form)
    throw new Error('Start subscription revealed no subscription.');
  return { ...view, box, form };
};

// Before a pick the cancel has no reason at all: the tagger would write an
// unset key as the text "undefined", which the contract accepts.
it.each([
  { pick: undefined, data: { id: subscription.id } },
  {
    pick: 'missing feature',
    data: { id: subscription.id, reason: 'missing feature' },
  },
])(
  'the cancel reason is the pick $pick, and none before one',
  ({ pick, data }) => {
    const { form, getByRole } = renderSubscribed();
    if (pick)
      fireEvent.change(
        getByRole('combobox', { name: 'Why are you cancelling?' }),
        {
          target: { value: pick },
        },
      );

    expect(getEvents(form, 'submit')[0]?.data).toEqual(data);
  },
);

// A box mounted again would send `subscription start` again, and a box that
// followed the pricing table would bill a plan nobody subscribed to.
test('a plan picked after Start subscription keeps the subscription box and its plan', () => {
  const { box, container, rerender } = renderSubscribed();

  rerender(<Billing plan={starter} />);
  const [start] = getEvents(box, 'impression');

  expect(container.querySelector('[data-elbaction="impression:start"]')).toBe(
    box,
  );
  expect({
    value: start?.data?.value,
    plans: start?.nested.map(({ data }) => data.id),
  }).toEqual({ value: defaultPlan.price, plans: [defaultPlan.id] });
});

test('a sent cancel says so and keeps the subscription box', () => {
  const { box, container, form, getByRole } = renderSubscribed();

  fireEvent.submit(form);
  act(() => jest.runAllTimers());

  expect(getByRole('status').textContent).toContain(
    'Your subscription is cancelled.',
  );
  expect(container.querySelector('[data-elbaction="impression:start"]')).toBe(
    box,
  );
});
