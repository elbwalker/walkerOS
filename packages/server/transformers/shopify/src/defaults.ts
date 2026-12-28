import type { Mapping } from '@walkeros/core';

/**
 * The rule per webhook topic, `*` for every other. Values are paths in the
 * payload `prepare` returns.
 */
export const defaultMapping: Record<string, Mapping.Rule> = {
  'orders/create': {
    name: 'order complete',
    data: {
      map: {
        id: 'id',
        value: 'money.subtotal_price',
        total: 'money.total_price',
        tax: 'money.total_tax',
        shipping: 'money.shipping',
        discount: 'money.discount',
        coupon: 'discount_codes.0.code',
        currency: 'money.currency',
        paymentMethod: 'payment_gateway_names.0',
        checkoutId: 'checkout_token',
      },
    },
    policy: {
      timestamp: 'processed_at',
      'user.id': 'customer.id',
      'custom.test': 'test',
      'custom.channel': 'source_name',
      'custom.paymentStatus': 'financial_status',
      nested: {
        loop: [
          'line_items',
          {
            map: {
              entity: { value: 'product' },
              data: {
                map: {
                  id: ['product_id', 'variant_id', 'sku', 'id'],
                  name: 'title',
                  variant: 'variant_title',
                  sku: 'sku',
                  brand: 'vendor',
                  price: 'money.price',
                  quantity: 'quantity',
                },
              },
            },
          },
        ],
      },
    },
  },
  'refunds/create': {
    name: 'order refund',
    data: {
      map: {
        id: 'order_id',
        value: 'money.refunded',
        currency: 'money.currency',
      },
    },
    policy: {
      timestamp: 'processed_at',
      nested: {
        loop: [
          'refund_line_items',
          {
            map: {
              entity: { value: 'product' },
              data: {
                map: {
                  id: [
                    'line_item.product_id',
                    'line_item.variant_id',
                    'line_item.sku',
                    'line_item.id',
                  ],
                  name: 'line_item.title',
                  variant: 'line_item.variant_title',
                  sku: 'line_item.sku',
                  brand: 'line_item.vendor',
                  quantity: 'quantity',
                },
              },
            },
          },
        ],
      },
    },
  },
  '*': { data: { map: { id: 'id' } } },
};
