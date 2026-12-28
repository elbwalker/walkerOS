import { Level, isObject } from '@walkeros/core';
import { examples } from '../dev';
import { signed, startShop } from './flow';
import { restOrder, sample } from './samples';

// Shopify publishes one body for several topics.
const topics: Array<[topic: string, file: string, id: string | undefined]> = [
  ['carts/create', 'carts-create', 'exampleCartId'],
  ['carts/update', 'carts-create', 'exampleCartId'],
  ['checkouts/create', 'checkouts-create', undefined],
  ['checkouts/update', 'checkouts-create', undefined],
  ['customers/create', 'customers-create', '706405506930370084'],
  ['customers/data_request', 'customers-data_request', undefined],
  ['customers/redact', 'customers-redact', undefined],
  ['draft_orders/create', 'draft_orders-create', '890612572568261625'],
  ['fulfillments/create', 'fulfillments-create', '123456'],
  ['fulfillments/update', 'fulfillments-create', '123456'],
  [
    'order_transactions/create',
    'order_transactions-create',
    '120560818172775265',
  ],
  ['orders/cancelled', 'orders-create', '820982911946154508'],
  ['orders/create', 'orders-create', '820982911946154508'],
  ['orders/edited', 'orders-edited', undefined],
  ['orders/fulfilled', 'orders-create', '820982911946154508'],
  ['orders/paid', 'orders-create', '820982911946154508'],
  ['orders/updated', 'orders-create', '820982911946154508'],
  ['refunds/create', 'refunds-create', '820982911946154508'],
  ['returns/request', 'returns-request', '123134564567890'],
  ['shop/redact', 'shop-redact', undefined],
  [
    'subscription_contracts/create',
    'subscription_contracts-create',
    '1996103578',
  ],
];

describe("Shopify's published bodies", () => {
  it.each(topics)('%s becomes an event', async (topic, file, id) => {
    const { send, delivered, logs } = await startShop();
    const result = await send(signed(topic, sample(file)));

    expect(result.ok).toBe(true);
    expect(delivered).toHaveLength(1);
    expect(delivered[0].data.id).toBe(id);
    expect(logs.filter(({ level }) => level === Level.ERROR)).toEqual([]);
  });

  // The examples hold cut bodies: the full ones must give the same event.
  it.each([
    ['orders/create', restOrder(), examples.step.orderComplete],
    ['orders/create', sample('orders-create'), examples.step.orderLargeIds],
    ['refunds/create', sample('refunds-create'), examples.step.orderRefund],
  ])('%s gives the event of its example', async (topic, rawBody, example) => {
    const { send, decoded } = await startShop();
    await send(signed(topic, rawBody));
    expect([['return', decoded[0]]]).toEqual(example.out);
  });
});

/** Every text below a key that holds personal data in Shopify's bodies. */
function personalTexts(value: unknown): string[] {
  const personal =
    /^(email|contact_email|phone|first_name|last_name|address1|address2|city|zip|company|note|browser_ip|user_agent|latitude|longitude)$/;
  if (Array.isArray(value)) return value.flatMap(personalTexts);
  if (!isObject(value)) return [];
  return Object.entries(value).flatMap(([key, child]) =>
    personal.test(key) && child !== null && child !== ''
      ? [String(child)]
      : personalTexts(child),
  );
}

describe('personal data', () => {
  it.each([
    ['orders/create', restOrder()],
    ['orders/create', sample('orders-create')],
    ['orders/cancelled', sample('orders-create')],
    ['refunds/create', sample('refunds-create')],
    ['customers/create', sample('customers-create')],
    ['draft_orders/create', sample('draft_orders-create')],
    ['checkouts/create', sample('checkouts-create')],
  ])('%s carries none by default', async (topic, rawBody) => {
    const texts = personalTexts(JSON.parse(rawBody));
    expect(texts.length).toBeGreaterThan(0);

    const { send, delivered, answers, logs } = await startShop();
    await send(signed(topic, rawBody));

    const left = JSON.stringify([delivered, answers, logs]);
    expect(delivered).toHaveLength(1);
    expect(texts.filter((text) => left.includes(text))).toEqual([]);
  });
});
