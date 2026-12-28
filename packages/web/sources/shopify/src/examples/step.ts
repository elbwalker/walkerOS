import type { Flow } from '@walkeros/core';
import type { Settings } from '../types';

/**
 * `in` is one entry of `window.shopifyPixel.events`, `out` what the source
 * hands the collector. Every entry is constructed from the types Shopify
 * documents, since Shopify publishes no sample of a pixel event.
 */

const shop = 'https://shop.example.com';
const clientId = '2cabc5d8-e728-4359-9173-4b31265cbac0';

/** The page an entry happened on, as `context.document` holds it. */
function page(pathname: string, title: string, search = '') {
  return {
    title,
    referrer: `${shop}/`,
    characterSet: 'UTF-8',
    location: { href: `${shop}${pathname}${search}`, pathname, search },
  };
}

const mugPage = page('/products/mug', 'Mug');
const cartPage = page('/cart', 'Your cart');
const checkoutPage = page('/checkouts/cn/c1001/information', 'Checkout');
const thankYouPage = page(
  '/checkouts/cn/c1001/thank-you',
  'Thank you',
  '?key=example-access-key',
);

function entry(
  name: string,
  data: Record<string, unknown>,
  document: ReturnType<typeof page>,
) {
  return {
    id: 'sh-7f1c2d40-3B1E',
    seq: 1,
    type: 'standard',
    name,
    clientId,
    timestamp: '2026-12-24T10:00:00.000Z',
    context: { document },
    data,
  };
}

/** What every event below carries, for the page it happened on. */
function sent(trigger: string, path: string) {
  return {
    trigger,
    timestamp: 1798106400000,
    user: { device: clientId },
    source: {
      type: 'shopify',
      platform: 'web',
      url: `${shop}${path}`,
      referrer: `${shop}/`,
    },
  };
}

const usd = (amount: number) => ({ amount, currencyCode: 'USD' });

const mug = {
  id: 'gid://shopify/ProductVariant/1011',
  title: 'Blue',
  untranslatedTitle: 'Blue',
  sku: 'MUG-BLUE',
  price: usd(50),
  image: { src: 'https://cdn.example.com/mug.jpg' },
  product: {
    id: 'gid://shopify/Product/101',
    title: 'Mug',
    untranslatedTitle: 'Mug',
    type: 'Kitchen',
    url: '/products/mug',
    vendor: 'Example Goods',
  },
};

const plate = {
  id: 'gid://shopify/ProductVariant/1021',
  title: null,
  untranslatedTitle: null,
  sku: '',
  price: usd(30),
  image: null,
  product: {
    id: 'gid://shopify/Product/102',
    title: 'Plate',
    untranslatedTitle: 'Plate',
    type: null,
    url: '/products/plate',
    vendor: 'Example Goods',
  },
};

const tenPercent = {
  type: 'DISCOUNT_CODE',
  title: 'TENPERCENT',
  allocationMethod: 'ACROSS',
  targetSelection: 'ALL',
  targetType: 'LINE_ITEM',
  value: { percentage: 10 },
};

const tenOffMugs = {
  type: 'AUTOMATIC',
  title: 'Ten off mugs',
  allocationMethod: 'ACROSS',
  targetSelection: 'ENTITLED',
  targetType: 'LINE_ITEM',
  value: usd(10),
};

/** Two mugs and a plate, a discount on the mugs and one on the whole order. */
const checkout = {
  token: 'c1001',
  currencyCode: 'USD',
  email: 'jane@example.com',
  phone: null,
  billingAddress: null,
  shippingAddress: null,
  order: null,
  attributes: [],
  discountApplications: [tenOffMugs, tenPercent],
  discountsAmount: usd(22),
  lineItems: [
    {
      id: '9001',
      title: 'Mug',
      quantity: 2,
      variant: mug,
      finalLinePrice: usd(90),
      discountAllocations: [
        { amount: usd(10), discountApplication: tenOffMugs },
        { amount: usd(9), discountApplication: tenPercent },
      ],
      properties: [],
      sellingPlanAllocation: null,
    },
    {
      id: '9002',
      title: 'Plate',
      quantity: 1,
      variant: plate,
      finalLinePrice: usd(30),
      discountAllocations: [
        { amount: usd(3), discountApplication: tenPercent },
      ],
      properties: [],
      sellingPlanAllocation: null,
    },
  ],
  delivery: {
    selectedDeliveryOptions: [
      {
        handle: 'standard',
        title: 'Standard',
        description: null,
        type: 'shipping',
        cost: usd(5),
        costAfterDiscounts: usd(0),
      },
    ],
  },
  shippingLine: { price: usd(5) },
  subtotalPrice: usd(108),
  totalPrice: usd(108),
  totalTax: usd(0),
  transactions: [
    {
      amount: usd(108),
      gateway: 'shopify_payments',
      paymentMethod: { name: 'Visa', type: 'creditCard' },
    },
  ],
};

const mugData = {
  id: '101',
  name: 'Mug',
  variant: 'Blue',
  sku: 'MUG-BLUE',
  brand: 'Example Goods',
};
const plateData = { id: '102', name: 'Plate', brand: 'Example Goods' };

const boughtProducts = [
  { entity: 'product', data: { ...mugData, price: 45, quantity: 2 } },
  { entity: 'product', data: { ...plateData, price: 30, quantity: 1 } },
];

export const pageViewed: Flow.StepExample<Settings> = {
  title: 'Page view',
  description:
    "A page of the shop becomes a page view. The address is the shop's page, not the one of the sandbox the pixel runs in.",
  in: entry('page_viewed', {}, mugPage),
  out: [
    [
      'elb',
      {
        ...sent('page_viewed', '/products/mug'),
        name: 'page view',
        data: { id: '/products/mug', title: 'Mug' },
      },
    ],
  ],
};

export const productViewed: Flow.StepExample<Settings> = {
  title: 'Product view',
  description: 'A product page becomes a product view of the shown variant.',
  in: entry('product_viewed', { productVariant: mug }, mugPage),
  out: [
    [
      'elb',
      {
        ...sent('product_viewed', '/products/mug'),
        name: 'product view',
        data: { ...mugData, price: 50, currency: 'USD' },
      },
    ],
  ],
};

export const collectionViewed: Flow.StepExample<Settings> = {
  title: 'List view',
  description:
    'A collection page becomes one list view with its products nested.',
  in: entry(
    'collection_viewed',
    {
      collection: {
        id: 'gid://shopify/Collection/301',
        title: 'Kitchen',
        productVariants: [mug, plate],
      },
    },
    page('/collections/kitchen', 'Kitchen'),
  ),
  out: [
    [
      'elb',
      {
        ...sent('collection_viewed', '/collections/kitchen'),
        name: 'list view',
        data: { id: '301', name: 'Kitchen', currency: 'USD' },
        nested: [
          { entity: 'product', data: { ...mugData, price: 50 } },
          { entity: 'product', data: { ...plateData, price: 30 } },
        ],
      },
    ],
  ],
};

export const searchSubmitted: Flow.StepExample<Settings> = {
  title: 'Search',
  description: 'A search in the shop becomes a search submit with its term.',
  in: entry(
    'search_submitted',
    { searchResult: { query: 'blue mug', productVariants: [mug] } },
    page('/search', 'Search', '?q=blue+mug'),
  ),
  out: [
    [
      'elb',
      {
        ...sent('search_submitted', '/search?q=blue+mug'),
        name: 'search submit',
        data: { term: 'blue mug' },
      },
    ],
  ],
};

export const productAdded: Flow.StepExample<Settings> = {
  title: 'Add to cart',
  description: 'A product put into the cart becomes a product add.',
  in: entry(
    'product_added_to_cart',
    {
      cartLine: {
        merchandise: mug,
        quantity: 2,
        cost: { totalAmount: usd(100) },
      },
    },
    mugPage,
  ),
  out: [
    [
      'elb',
      {
        ...sent('product_added_to_cart', '/products/mug'),
        name: 'product add',
        data: { ...mugData, price: 50, currency: 'USD', quantity: 2 },
      },
    ],
  ],
};

export const productRemoved: Flow.StepExample<Settings> = {
  title: 'Remove from cart',
  description: 'A product taken out of the cart becomes a product remove.',
  in: entry(
    'product_removed_from_cart',
    {
      cartLine: {
        merchandise: plate,
        quantity: 1,
        cost: { totalAmount: usd(30) },
      },
    },
    cartPage,
  ),
  out: [
    [
      'elb',
      {
        ...sent('product_removed_from_cart', '/cart'),
        name: 'product remove',
        data: { ...plateData, price: 30, currency: 'USD', quantity: 1 },
      },
    ],
  ],
};

export const cartViewed: Flow.StepExample<Settings> = {
  title: 'Cart view',
  description:
    'The cart page becomes a cart view with one nested product per line.',
  in: entry(
    'cart_viewed',
    {
      cart: {
        id: 'gid://shopify/Cart/c1?key=example-cart-key',
        totalQuantity: 3,
        attributes: [],
        cost: { totalAmount: usd(130) },
        lines: [
          {
            merchandise: mug,
            quantity: 2,
            cost: { totalAmount: usd(100) },
          },
          {
            merchandise: plate,
            quantity: 1,
            cost: { totalAmount: usd(30) },
          },
        ],
      },
    },
    cartPage,
  ),
  out: [
    [
      'elb',
      {
        ...sent('cart_viewed', '/cart'),
        name: 'cart view',
        data: { value: 130, currency: 'USD', quantity: 3 },
        nested: [
          { entity: 'product', data: { ...mugData, price: 50, quantity: 2 } },
          { entity: 'product', data: { ...plateData, price: 30, quantity: 1 } },
        ],
      },
    ],
  ],
};

export const checkoutStarted: Flow.StepExample<Settings> = {
  title: 'Checkout start',
  description:
    'The start of the checkout carries its value, its discounts and one nested product per line. The email in the entry does not reach the event.',
  in: entry('checkout_started', { checkout }, checkoutPage),
  out: [
    [
      'elb',
      {
        ...sent('checkout_started', '/checkouts/cn/c1001/information'),
        name: 'checkout start',
        data: {
          id: 'c1001',
          value: 108,
          currency: 'USD',
          coupon: 'TENPERCENT',
          discount: 12,
        },
        nested: boughtProducts,
      },
    ],
  ],
};

export const checkoutShipping: Flow.StepExample<Settings> = {
  title: 'Checkout shipping',
  description:
    'The chosen shipping becomes a checkout shipping with the name of the delivery option.',
  in: entry('checkout_shipping_info_submitted', { checkout }, checkoutPage),
  out: [
    [
      'elb',
      {
        ...sent(
          'checkout_shipping_info_submitted',
          '/checkouts/cn/c1001/information',
        ),
        name: 'checkout shipping',
        data: {
          id: 'c1001',
          value: 108,
          currency: 'USD',
          shippingMethod: 'Standard',
        },
      },
    ],
  ],
};

export const checkoutPayment: Flow.StepExample<Settings> = {
  title: 'Checkout payment',
  description:
    'The submitted payment becomes a checkout payment. Shopify may leave the method out for cards.',
  in: entry('payment_info_submitted', { checkout }, checkoutPage),
  out: [
    [
      'elb',
      {
        ...sent('payment_info_submitted', '/checkouts/cn/c1001/information'),
        name: 'checkout payment',
        data: {
          id: 'c1001',
          value: 108,
          currency: 'USD',
          paymentMethod: 'shopify_payments',
        },
      },
    ],
  ],
};

export const checkoutCompleted: Flow.StepExample<Settings> = {
  title: 'Order',
  description:
    'A completed checkout becomes an order complete. Its id comes from the order id, so the webhook of the same order carries the same one. The address loses its query, because Shopify puts an access key there. value is the sum of price times quantity minus discount: 2 x 45 + 30 - 12 = 108.',
  in: entry(
    'checkout_completed',
    {
      checkout: {
        ...checkout,
        order: {
          id: '5772377096262',
          customer: { id: '2001', isFirstOrder: true },
        },
      },
    },
    thankYouPage,
  ),
  out: [
    [
      'elb',
      {
        ...sent('checkout_completed', '/checkouts/cn/c1001/thank-you'),
        id: '90d32665982b2c79',
        name: 'order complete',
        data: {
          id: '5772377096262',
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
        user: { id: '2001', device: clientId },
        nested: boughtProducts,
      },
    ],
  ],
};

export const contactInfo: Flow.StepExample<Settings> = {
  title: 'Any other event',
  description:
    'An event without a rule of its own keeps its Shopify name and carries the checkout id only.',
  in: entry('checkout_contact_info_submitted', { checkout }, checkoutPage),
  out: [
    [
      'elb',
      {
        ...sent(
          'checkout_contact_info_submitted',
          '/checkouts/cn/c1001/information',
        ),
        name: 'shopify checkout_contact_info_submitted',
        data: { id: 'c1001' },
      },
    ],
  ],
};

const sizeGuide = {
  id: 'sh-7f1c2d40-3B1F',
  type: 'custom',
  name: 'my_store:size_guide',
  clientId,
  timestamp: '2026-12-24T10:00:00.000Z',
  context: { document: mugPage },
  customData: { product: 'Mug', sizes: ['S', 'M'] },
};

export const customEvent: Flow.StepExample<Settings> = {
  title: "The shop's own event",
  description:
    'An event the shop publishes with Shopify.analytics.publish carries its customData.',
  in: sizeGuide,
  out: [
    [
      'elb',
      {
        ...sent('my_store:size_guide', '/products/mug'),
        name: 'shopify my_store:size_guide',
        data: { customData: { product: 'Mug', sizes: ['S', 'M'] } },
      },
    ],
  ],
};

export const ownRule: Flow.StepExample<Settings> = {
  title: 'Name an own event',
  description:
    "A rule in settings.mapping names the shop's event and takes its customData as the event's data.",
  settings: {
    mapping: {
      'my_store:size_guide': { name: 'guide open', data: 'customData' },
    },
  },
  in: sizeGuide,
  out: [
    [
      'elb',
      {
        ...sent('my_store:size_guide', '/products/mug'),
        name: 'guide open',
        data: { product: 'Mug', sizes: ['S', 'M'] },
      },
    ],
  ],
};

export const minimalNulls: Flow.StepExample<Settings> = {
  public: false,
  description:
    'A checkout whose nullable fields are all null: the event goes out with what is left.',
  in: entry(
    'payment_info_submitted',
    {
      checkout: {
        token: null,
        currencyCode: null,
        email: null,
        phone: null,
        smsMarketingPhone: null,
        billingAddress: null,
        shippingAddress: null,
        order: null,
        attributes: [],
        delivery: null,
        discountApplications: [],
        discountsAmount: null,
        lineItems: [
          {
            id: null,
            title: null,
            quantity: 1,
            variant: null,
            finalLinePrice: usd(30),
            discountAllocations: [],
            properties: [],
            sellingPlanAllocation: null,
          },
        ],
        shippingLine: null,
        subtotalPrice: null,
        totalPrice: null,
        totalTax: usd(0),
        transactions: [],
      },
    },
    checkoutPage,
  ),
  out: [
    [
      'elb',
      {
        ...sent('payment_info_submitted', '/checkouts/cn/c1001/information'),
        name: 'checkout payment',
        data: {},
      },
    ],
  ],
};

export const consentGiven: Flow.StepExample<Settings> = {
  title: 'Consent given',
  description:
    "The visitor accepts in the shop's banner. Shopify reports the change and the source grants the three groups.",
  in: {
    customerPrivacy: {
      analyticsProcessingAllowed: true,
      marketingAllowed: true,
      preferencesProcessingAllowed: true,
      saleOfDataAllowed: true,
    },
  },
  out: [
    [
      'elb',
      'walker consent',
      { analytics: true, marketing: true, functional: true },
    ],
  ],
};

export const consentDenied: Flow.StepExample<Settings> = {
  title: 'Consent denied',
  description: 'The visitor declines, and the source denies the three groups.',
  in: {
    customerPrivacy: {
      analyticsProcessingAllowed: false,
      marketingAllowed: false,
      preferencesProcessingAllowed: false,
      saleOfDataAllowed: false,
    },
  },
  out: [
    [
      'elb',
      'walker consent',
      { analytics: false, marketing: false, functional: false },
    ],
  ],
};

export const saleOfDataDenied: Flow.StepExample<Settings> = {
  title: 'Opt-out of data sale',
  description:
    'The visitor allows marketing but not the sale of data, as Global Privacy Control sets it. Both keys report to marketing and the denial wins.',
  in: {
    customerPrivacy: {
      analyticsProcessingAllowed: true,
      marketingAllowed: true,
      preferencesProcessingAllowed: true,
      saleOfDataAllowed: false,
    },
  },
  out: [
    [
      'elb',
      'walker consent',
      { analytics: true, marketing: false, functional: true },
    ],
  ],
};
