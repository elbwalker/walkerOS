import { render, within } from '@testing-library/react';
import { ChoiceGroup } from './ChoiceGroup';

const renderGroup = () =>
  render(
    <ChoiceGroup
      legend="Payment"
      name="payment"
      options={[
        { value: 'card', label: 'Card' },
        { value: 'paypal', label: 'PayPal' },
        { value: 'invoice', label: 'Invoice', hint: 'Pay within 14 days' },
      ]}
      action="payment"
      scope="step:3;value:249;currency:EUR"
    />,
  );

// A click on a card's label also clicks its radio: an action on the label or
// the card would send one pick twice.
test('the click action sits on each radio and nowhere else, in its own checkout scope', () => {
  const { container } = renderGroup();
  const group = within(container).getByRole('group', { name: 'Payment' });
  const radios = within(group).getAllByRole('radio');

  expect(Array.from(container.querySelectorAll('[data-elbaction]'))).toEqual(
    radios,
  );
  expect(
    radios.map((radio) => [
      radio.getAttribute('data-elbaction'),
      radio.getAttribute('data-elb-checkout'),
    ]),
  ).toEqual([
    ['click:payment', 'paymentMethod:card'],
    ['click:payment', 'paymentMethod:paypal'],
    ['click:payment', 'paymentMethod:invoice'],
  ]);
  expect(group.getAttribute('data-elb')).toBe('checkout');
  expect(group.getAttribute('data-elb-checkout')).toBe(
    'step:3;value:249;currency:EUR',
  );
});

// The buyer picks, so every order sends its step; Confirm waits for a pick.
test('no radio is picked at first and each is required', () => {
  const { container } = renderGroup();
  expect(
    within(container)
      .getAllByRole('radio')
      .map((radio) => [radio.matches(':checked'), radio.matches(':required')]),
  ).toEqual([
    [false, true],
    [false, true],
    [false, true],
  ]);
});
