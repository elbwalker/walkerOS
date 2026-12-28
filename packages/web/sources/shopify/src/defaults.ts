import type { Mapping } from '@walkeros/core';

/** Shopify's consent keys and the group each one reports to. */
export const defaultCategoryMap: Record<string, string> = {
  analyticsProcessingAllowed: 'analytics',
  marketingAllowed: 'marketing',
  saleOfDataAllowed: 'marketing',
  preferencesProcessingAllowed: 'functional',
};

const boughtProducts: Mapping.Value = {
  loop: [
    'data.checkout.lineItems',
    {
      map: {
        entity: { value: 'product' },
        data: {
          map: {
            id: ['variant.product.id', 'variant.id', 'variant.sku', 'id'],
            name: 'title',
            variant: 'variant.title',
            sku: 'variant.sku',
            brand: 'variant.product.vendor',
            price: 'money.price',
            quantity: 'quantity',
          },
        },
      },
    },
  ],
};

// The currency of the amount itself comes first: the other one can be null.
const checkoutCurrency = [
  'data.checkout.subtotalPrice.currencyCode',
  'data.checkout.currencyCode',
];

const checkout: Mapping.Map = {
  id: 'data.checkout.token',
  value: 'data.checkout.subtotalPrice.amount',
  currency: checkoutCurrency,
};

const paymentMethod = 'data.checkout.transactions.0.gateway';
const customer = { 'user.id': 'data.checkout.order.customer.id' };

const cartLine: Mapping.Map = {
  id: [
    'data.cartLine.merchandise.product.id',
    'data.cartLine.merchandise.id',
    'data.cartLine.merchandise.sku',
  ],
  name: 'data.cartLine.merchandise.product.title',
  variant: 'data.cartLine.merchandise.title',
  sku: 'data.cartLine.merchandise.sku',
  brand: 'data.cartLine.merchandise.product.vendor',
  price: 'data.cartLine.money.price',
  currency: [
    'data.cartLine.cost.totalAmount.currencyCode',
    'data.cartLine.merchandise.price.currencyCode',
  ],
  quantity: 'data.cartLine.quantity',
};

/**
 * The rule per Shopify event, `*` for every other. Values are paths in the
 * event `prepare` returns.
 */
export const defaultMapping: Record<string, Mapping.Rule> = {
  page_viewed: {
    name: 'page view',
    data: {
      map: {
        id: 'context.document.location.pathname',
        title: 'context.document.title',
      },
    },
  },
  product_viewed: {
    name: 'product view',
    data: {
      map: {
        id: [
          'data.productVariant.product.id',
          'data.productVariant.id',
          'data.productVariant.sku',
        ],
        name: 'data.productVariant.product.title',
        variant: 'data.productVariant.title',
        sku: 'data.productVariant.sku',
        brand: 'data.productVariant.product.vendor',
        price: 'data.productVariant.price.amount',
        currency: 'data.productVariant.price.currencyCode',
      },
    },
  },
  collection_viewed: {
    name: 'list view',
    data: {
      map: {
        id: 'data.collection.id',
        name: 'data.collection.title',
        currency: 'data.collection.productVariants.0.price.currencyCode',
      },
    },
    policy: {
      nested: {
        loop: [
          'data.collection.productVariants',
          {
            map: {
              entity: { value: 'product' },
              data: {
                map: {
                  id: ['product.id', 'id', 'sku'],
                  name: 'product.title',
                  variant: 'title',
                  sku: 'sku',
                  brand: 'product.vendor',
                  price: 'price.amount',
                },
              },
            },
          },
        ],
      },
    },
  },
  search_submitted: {
    name: 'search submit',
    data: { map: { term: 'data.searchResult.query' } },
  },
  product_added_to_cart: { name: 'product add', data: { map: cartLine } },
  product_removed_from_cart: {
    name: 'product remove',
    data: { map: cartLine },
  },
  cart_viewed: {
    name: 'cart view',
    data: {
      map: {
        value: 'data.cart.cost.totalAmount.amount',
        currency: 'data.cart.cost.totalAmount.currencyCode',
        quantity: 'data.cart.totalQuantity',
      },
    },
    policy: {
      nested: {
        loop: [
          'data.cart.lines',
          {
            map: {
              entity: { value: 'product' },
              data: {
                map: {
                  id: [
                    'merchandise.product.id',
                    'merchandise.id',
                    'merchandise.sku',
                  ],
                  name: 'merchandise.product.title',
                  variant: 'merchandise.title',
                  sku: 'merchandise.sku',
                  brand: 'merchandise.product.vendor',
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
  checkout_started: {
    name: 'checkout start',
    data: {
      map: {
        ...checkout,
        coupon: 'data.checkout.coupon',
        discount: 'data.checkout.money.discount',
      },
    },
    policy: { ...customer, nested: boughtProducts },
  },
  checkout_shipping_info_submitted: {
    name: 'checkout shipping',
    data: {
      map: {
        ...checkout,
        shippingMethod:
          'data.checkout.delivery.selectedDeliveryOptions.0.title',
      },
    },
    policy: customer,
  },
  payment_info_submitted: {
    name: 'checkout payment',
    data: { map: { ...checkout, paymentMethod } },
    policy: customer,
  },
  checkout_completed: {
    name: 'order complete',
    data: {
      map: {
        id: 'data.checkout.order.id',
        value: 'data.checkout.subtotalPrice.amount',
        total: 'data.checkout.totalPrice.amount',
        tax: 'data.checkout.totalTax.amount',
        shipping: 'data.checkout.money.shipping',
        discount: 'data.checkout.money.discount',
        coupon: 'data.checkout.coupon',
        currency: checkoutCurrency,
        paymentMethod,
        checkoutId: 'data.checkout.token',
      },
    },
    policy: { ...customer, nested: boughtProducts },
  },
  '*': {
    data: { map: { id: 'data.checkout.token', customData: 'customData' } },
    policy: customer,
  },
};
