import type { Flow } from '@walkeros/core';
import type { Settings } from '../types';
import * as deliveries from './deliveries';

/**
 * `in` is what the transformer reads from its ingest: the request headers and
 * the body as received. `out` is `[['return', event]]`, or
 * `[['return', false]]` for a delivery that ends without an event.
 */

const settings = { secret: 'example-webhook-secret' };
const webhookId = 'b54557e4-bdd9-4b37-8a5f-bf7d70bcd043';

function delivery(
  topic: string,
  { signature, rawBody }: { signature: string; rawBody: string },
  id = webhookId,
) {
  return {
    headers: {
      'content-type': 'application/json',
      'x-shopify-topic': topic,
      'x-shopify-hmac-sha256': signature,
      'x-shopify-webhook-id': id,
    },
    rawBody,
  };
}

const source = { type: 'shopify', platform: 'server' };

function ipod(variant: string, sku: string, price: number) {
  return {
    entity: 'product',
    data: {
      id: '632910392',
      name: 'IPod Nano - 8gb',
      variant,
      sku,
      price,
      quantity: 1,
    },
  };
}

function ipods(price: number) {
  return [
    ipod('green', 'IPOD2008GREEN', price),
    ipod('red', 'IPOD2008RED', price),
    ipod('black', 'IPOD2008BLACK', price),
  ];
}

const completedOrder = {
  id: '84d88088278d1e06',
  name: 'order complete',
  trigger: 'orders/create',
  timestamp: 1199980800000,
  data: {
    id: '450789469',
    value: 587,
    total: 598.94,
    tax: 11.94,
    shipping: 0,
    discount: 10,
    coupon: 'TENOFF',
    currency: 'USD',
    paymentMethod: 'bogus',
    checkoutId: 'bd5a8aa1ecd019dd3520ff791ee3a24c',
  },
  user: { id: '207119551' },
  custom: { test: false, channel: 'web', paymentStatus: 'partially_refunded' },
  nested: ipods(199),
  source,
};

export const orderComplete: Flow.StepExample<Settings> = {
  title: 'Order',
  description:
    "A new order becomes an order complete with one nested product per line. Shopify's sample order, with its subtotal set to 587.00: the published 597.00 leaves out the 10.00 discount that its own total of 598.94 includes.",
  settings,
  in: delivery('orders/create', deliveries.order),
  out: [['return', completedOrder]],
};

export const extendedRule: Flow.StepExample<Settings> = {
  title: 'Add a field to a default rule',
  description:
    'extend keeps the default rule and adds the customer email, which no event carries unless a rule names it.',
  settings: {
    ...settings,
    mapping: {
      'orders/create': { extend: { policy: { 'user.email': 'email' } } },
    },
  },
  in: delivery('orders/create', deliveries.orderWithEmail),
  out: [
    [
      'return',
      {
        ...completedOrder,
        user: { id: '207119551', email: 'bob.norman@mail.example.com' },
      },
    ],
  ],
};

export const orderLargeIds: Flow.StepExample<Settings> = {
  public: false,
  description:
    'Ids above 2^53 keep every digit, and a line without a product id falls back to its sku.',
  settings,
  in: delivery('orders/create', deliveries.orderLargeIds),
  out: [
    [
      'return',
      {
        id: 'a9132f379af7ee9c',
        name: 'order complete',
        trigger: 'orders/create',
        timestamp: 1640995200000,
        data: {
          id: '820982911946154508',
          value: 404.95,
          total: 404.95,
          tax: 0,
          shipping: 0,
          currency: 'USD',
          paymentMethod: 'visa',
        },
        user: { id: '115310627314723954' },
        custom: { test: true, channel: 'web', paymentStatus: 'voided' },
        nested: [
          {
            entity: 'product',
            data: {
              id: '788032119674292922',
              name: 'Aviator sunglasses',
              sku: 'SKU2006-001',
              price: 89.99,
              quantity: 1,
            },
          },
          {
            entity: 'product',
            data: {
              id: 'LENS-PROTECT-2YR',
              name: 'Lens Protection Plan (2 Year)',
              sku: 'LENS-PROTECT-2YR',
              price: 19.99,
              quantity: 1,
            },
          },
          {
            entity: 'product',
            data: {
              id: 'CASE-LEATHER-PREM',
              name: 'Premium Leather Case',
              sku: 'CASE-LEATHER-PREM',
              price: 24.99,
              quantity: 1,
            },
          },
          {
            entity: 'product',
            data: {
              id: '788032119674292922',
              name: 'Mid-century lounger',
              sku: 'SKU2006-020',
              price: 159.99,
              quantity: 1,
            },
          },
          {
            entity: 'product',
            data: {
              id: '788032119674292922',
              name: 'Coffee table',
              sku: 'SKU2006-035',
              price: 119.99,
              quantity: 1,
            },
          },
        ],
        source,
      },
    ],
  ],
};

export const orderDiscounts: Flow.StepExample<Settings> = {
  public: false,
  description:
    "Constructed: a product discount lowers that line's price, an order discount is the event's discount, and shipping made free by a code is 0. value is the sum of price times quantity minus discount: 2 x 45 + 30 - 12 = 108.",
  settings,
  in: delivery('orders/create', deliveries.orderDiscounts),
  out: [
    [
      'return',
      {
        id: 'fdf51722a23a9e0e',
        name: 'order complete',
        trigger: 'orders/create',
        timestamp: 1798106400000,
        data: {
          id: '1001',
          value: 108,
          total: 108,
          tax: 0,
          shipping: 0,
          discount: 12,
          coupon: 'TENPERCENT',
          currency: 'USD',
          paymentMethod: 'shopify_payments',
          checkoutId: 'c1001',
        },
        user: { id: '2001' },
        custom: { test: false, channel: 'web', paymentStatus: 'paid' },
        nested: [
          {
            entity: 'product',
            data: {
              id: '101',
              name: 'Mug',
              variant: 'Blue',
              sku: 'MUG-BLUE',
              brand: 'Example Goods',
              price: 45,
              quantity: 2,
            },
          },
          {
            entity: 'product',
            data: {
              id: '102',
              name: 'Plate',
              brand: 'Example Goods',
              price: 30,
              quantity: 1,
            },
          },
        ],
        source,
      },
    ],
  ],
};

export const orderForeignCurrency: Flow.StepExample<Settings> = {
  public: false,
  description:
    'Constructed: a buyer pays in EUR in a shop that keeps its books in USD. Every amount is what the buyer paid.',
  settings,
  in: delivery('orders/create', deliveries.orderInEuro),
  out: [
    [
      'return',
      {
        ...completedOrder,
        data: {
          ...completedOrder.data,
          value: 528.3,
          total: 539.05,
          tax: 10.75,
          discount: 9,
          currency: 'EUR',
        },
        nested: ipods(179.1),
      },
    ],
  ],
};

export const orderRefund: Flow.StepExample<Settings> = {
  title: 'Refund',
  description:
    'A refund becomes an order refund: the id of the order, the money paid back (75.00 and 10.00) and the refunded lines.',
  settings,
  in: delivery('refunds/create', deliveries.refund),
  out: [
    [
      'return',
      {
        id: '8317b7b00be4f4d6',
        name: 'order refund',
        trigger: 'refunds/create',
        timestamp: 1640995200000,
        data: { id: '820982911946154508', value: 85, currency: 'USD' },
        nested: [
          {
            entity: 'product',
            data: {
              id: '788032119674292922',
              name: 'Aviator sunglasses',
              sku: 'SKU2006-001',
              quantity: 1,
            },
          },
          {
            entity: 'product',
            data: {
              id: 'LENS-PROTECT-2YR',
              name: 'Lens Protection Plan (2 Year)',
              sku: 'LENS-PROTECT-2YR',
              quantity: 1,
            },
          },
          {
            entity: 'product',
            data: {
              id: 'CASE-LEATHER-PREM',
              name: 'Premium Leather Case',
              sku: 'CASE-LEATHER-PREM',
              quantity: 1,
            },
          },
          {
            entity: 'product',
            data: {
              id: '788032119674292922',
              name: 'Mid-century lounger',
              sku: 'SKU2006-020',
              quantity: 1,
            },
          },
          {
            entity: 'product',
            data: {
              id: '788032119674292922',
              name: 'Coffee table',
              sku: 'SKU2006-035',
              quantity: 1,
            },
          },
        ],
        source,
      },
    ],
  ],
};

export const secondRefund: Flow.StepExample<Settings> = {
  public: false,
  description:
    'A second refund of the same order is an event of its own, with its own id. Its payment is still pending, which counts.',
  settings,
  in: delivery('refunds/create', deliveries.secondRefund),
  out: [
    [
      'return',
      {
        id: 'd84c2af45842ccb6',
        name: 'order refund',
        trigger: 'refunds/create',
        timestamp: 1640995200000,
        data: { id: '820982911946154508', value: 20, currency: 'USD' },
        nested: [],
        source,
      },
    ],
  ],
};

export const refundWithoutMoney: Flow.StepExample<Settings> = {
  public: false,
  description:
    'A refund whose payment failed moved no money: no event and one debug line.',
  settings,
  in: delivery('refunds/create', deliveries.refundWithoutMoney),
  out: [['return', false]],
};

export const otherTopic: Flow.StepExample<Settings> = {
  title: 'Any other topic',
  description:
    'A topic without a rule of its own becomes shopify and its topic, with the id and nothing else.',
  settings,
  in: delivery('orders/cancelled', deliveries.orderCancelled),
  out: [
    [
      'return',
      {
        id: '613c46c2ccfdb3ba',
        name: 'shopify orders/cancelled',
        trigger: 'orders/cancelled',
        data: { id: '820982911946154508' },
        source,
      },
    ],
  ],
};

function updatedOrder(id: string) {
  return {
    id,
    name: 'shopify orders/updated',
    trigger: 'orders/updated',
    data: { id: '820982911946154508' },
    source,
  };
}

export const topicResent: Flow.StepExample<Settings> = {
  public: false,
  description:
    'Shopify keeps the webhook id when it sends a delivery again, so the event keeps its id.',
  settings,
  in: delivery('orders/updated', deliveries.orderUpdated),
  out: [['return', updatedOrder('a765eaaff0e2d0be')]],
};

export const topicAgain: Flow.StepExample<Settings> = {
  public: false,
  description:
    'The next update of the same order has another webhook id, so it is another event.',
  settings,
  in: delivery(
    'orders/updated',
    deliveries.orderUpdated,
    '0d0f5f8e-0b1c-4a53-9f0e-6c1b5a7d2e44',
  ),
  out: [['return', updatedOrder('c14cd0a3bfd171c7')]],
};

export const addedTopic: Flow.StepExample<Settings> = {
  title: 'Name another topic',
  description:
    'A rule for draft_orders/create names the event and picks its data.',
  settings: {
    ...settings,
    mapping: {
      'draft_orders/create': {
        name: 'quote create',
        data: { map: { id: 'id', status: 'status' } },
      },
    },
  },
  in: delivery('draft_orders/create', deliveries.draftOrder),
  out: [
    [
      'return',
      {
        id: '9627698d0711813b',
        name: 'quote create',
        trigger: 'draft_orders/create',
        data: { id: '890612572568261625', status: 'open' },
        source,
      },
    ],
  ],
};

export const ignoredTopic: Flow.StepExample<Settings> = {
  public: false,
  description:
    'A topic whose rule sets ignore ends without an event and with one debug line.',
  settings: { ...settings, mapping: { 'carts/update': { ignore: true } } },
  in: delivery('carts/update', deliveries.cart),
  out: [['return', false]],
};

export const notJson: Flow.StepExample<Settings> = {
  public: false,
  description:
    'A signed body that is not JSON (a webhook set to XML in the Shopify admin) fails with invalid. The error line names the topic.',
  settings,
  in: delivery('orders/create', deliveries.notJson),
  out: [],
  outcome: { status: 'failed', code: 'invalid', retryable: false },
};

export const orderWithoutMoney: Flow.StepExample<Settings> = {
  public: false,
  description:
    "An order without subtotal_price_set, for example one a webhook's include_fields left out, fails with invalid instead of counting as a purchase without a value. The error line names the topic and the key.",
  settings,
  in: delivery('orders/create', deliveries.orderWithoutSubtotal),
  out: [],
  outcome: { status: 'failed', code: 'invalid', retryable: false },
};

export const badSignature: Flow.StepExample<Settings> = {
  public: false,
  description:
    'A request whose signature matches no configured secret is answered with 401 and fails with invalid. Nothing of it is read.',
  settings,
  in: delivery('orders/create', {
    ...deliveries.order,
    signature: deliveries.refund.signature,
  }),
  out: [],
  outcome: { status: 'failed', code: 'invalid', retryable: false },
};

export const notWired: Flow.StepExample<Settings> = {
  public: false,
  description:
    "An event whose ingest has no headers or no rawBody: the source's config.ingest does not map them, or the webhook sends XML and the source does not read it. The request is answered with 500, so Shopify sends it again, and the event fails with missing-input.",
  settings,
  in: { name: 'page view', source: { type: 'express', platform: 'server' } },
  out: [],
  outcome: { status: 'failed', code: 'missing-input', retryable: false },
};
