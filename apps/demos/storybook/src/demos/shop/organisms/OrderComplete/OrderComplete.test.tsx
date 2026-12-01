import { act, fireEvent, render, within } from '@testing-library/react';
import { testControls } from '../../../__fixtures__/controls';
import { taggedElements } from '../../../__fixtures__/taggedElements';
import { ShopPage } from '../../pages/ShopPage';

const renderShop = () => render(<ShopPage controls={testControls()} />);

const orderSection = (container: HTMLElement) => {
  const section = container.querySelector('#order');
  if (!(section instanceof HTMLElement)) throw new Error('No order section.');
  return section;
};

// Picks a delivery and a payment, then confirms, as a buyer does.
function confirmOrder(container: HTMLElement) {
  for (const legend of ['Delivery method', 'Payment']) {
    const group = within(container).getByRole('group', { name: legend });
    fireEvent.click(within(group).getAllByRole('radio')[0]);
  }
  fireEvent.click(
    within(container).getByRole('button', { name: 'Confirm order' }),
  );
}

// Scrolling never makes revenue, and a reload never repeats it.
test('the order shows only after Confirm and hides again after a reload', () => {
  const first = renderShop();
  expect(taggedElements(orderSection(first.container))).toEqual([]);

  confirmOrder(first.container);
  const order = orderSection(first.container).querySelector(
    '[data-elb="order"]',
  );
  expect(order?.getAttribute('data-elbaction')).toBe('impression:complete');
  first.unmount();

  const reloaded = renderShop();
  expect(taggedElements(orderSection(reloaded.container))).toEqual([]);
});

// The order box appears after walker.js has run; only a data-elbobserve
// container makes walker.js register it, so its completion fires.
test('the order section is watched for the order box that appears later', () => {
  const { container } = renderShop();
  expect(orderSection(container).hasAttribute('data-elbobserve')).toBe(true);
});

test('one click on Cancel order shows the refund status and removes the button', () => {
  const { container } = renderShop();
  confirmOrder(container);
  const order = within(orderSection(container));
  const cancel = order.getByRole('button', { name: 'Cancel order' });
  expect(cancel.getAttribute('data-elbaction')).toBe('click:refund');

  fireEvent.click(cancel);
  // The button stays until walker.js has read its tags on the document.
  act(() => {
    jest.runOnlyPendingTimers();
  });

  expect(order.queryByRole('button', { name: 'Cancel order' })).toBeNull();
  expect(order.getByRole('status').textContent).toContain('Order cancelled.');
});
