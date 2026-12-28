import { isObject } from '@walkeros/core';
import { examples } from '../dev';
import { closeShops, consent, openShop } from './flow';

beforeEach(() => {
  jest.useRealTimers();
});
afterEach(closeShops);

const address = (kind: string) => ({
  address1: `${kind} Street 12`,
  address2: `${kind} Floor 3`,
  city: `${kind} City`,
  country: `${kind} Country`,
  countryCode: `${kind} CC`,
  firstName: `${kind} Jane`,
  lastName: `${kind} Doe`,
  phone: `${kind} +15550100`,
  province: `${kind} Province`,
  provinceCode: `${kind} PC`,
  zip: `${kind} 90210`,
});

/** Every documented field of a checkout that can hold something personal. */
const personal = {
  email: 'jane.doe@example.com',
  phone: '+15550101',
  smsMarketingPhone: '+15550102',
  billingAddress: address('Billing'),
  shippingAddress: address('Shipping'),
  attributes: [{ key: 'gift note', value: 'Happy birthday Jane' }],
};

function texts(value: unknown): string[] {
  if (typeof value === 'string') return [value];
  if (Array.isArray(value)) return value.flatMap(texts);
  return isObject(value) ? Object.values(value).flatMap(texts) : [];
}

function fullCheckout(): unknown {
  const { in: entry } = examples.step.checkoutCompleted;
  if (!isObject(entry) || !isObject(entry.data)) return undefined;
  const { checkout } = entry.data;
  if (!isObject(checkout) || !Array.isArray(checkout.lineItems))
    return undefined;
  return {
    ...checkout,
    ...personal,
    lineItems: checkout.lineItems.map((line) => ({
      ...line,
      properties: [{ key: 'engraving', value: 'For Jane Doe' }],
    })),
  };
}

const secrets = [...texts(personal), 'For Jane Doe'];

describe('personal data', () => {
  it.each([
    'checkout_started',
    'checkout_contact_info_submitted',
    'checkout_address_info_submitted',
    'checkout_shipping_info_submitted',
    'payment_info_submitted',
    'checkout_completed',
  ])('%s carries only the customer id by default', async (name) => {
    const { live, warehouse, logs } = await openShop({
      init: { ...consent(true), data: { customer: personal } },
    });
    await live({ name, data: { checkout: fullCheckout() } });

    expect(warehouse).toMatchObject([{ user: { id: '2001' } }]);
    const left = JSON.stringify([warehouse, logs]);
    expect(secrets.filter((text) => left.includes(text))).toEqual([]);
  });

  it.each([
    [
      'alert_displayed',
      {
        alert: {
          type: 'INPUT_INVALID',
          target: 'cart.deliveryGroups[0].deliveryAddress.address1',
          message: 'Enter a valid address, not typed-by-visitor',
          value: 'typed-by-visitor',
        },
      },
    ],
    ['clicked', { element: { value: 'typed-by-visitor' } }],
  ])('%s carries nothing a visitor typed', async (name, data) => {
    const { live, warehouse, logs } = await openShop();
    await live({ name, data });
    expect(warehouse).toMatchObject([{ name: `shopify ${name}`, data: {} }]);
    expect(JSON.stringify([warehouse, logs])).not.toContain('typed-by-visitor');
  });
});
